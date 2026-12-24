(function (global) {
  'use strict';

  const D = global.HF_EQUIP;
  const SYM = global.HF_SVG;
  const RTR = global.HF_ROUTER;
  const HYD = global.HF_HYD;
  const SCN = global.HF_SCENARIOS;
  const EXP = global.HF_EXPORT;
  const CARD = global.HF_CARD;
  const TRIM = global.HF_TRIM;
  const OPS = global.HF_OPS;
  const POP = global.HF_POP;
  const TBL = global.HF_TABLES;

  const STORAGE_KEY = 'hydroflow_studio_v8_state';
  const VISIBLE_COUNT = Object.values(D.EQUIP_DEFS).filter(d => !d.hidden).length;
  const $ = id => document.getElementById(id);

  const state = {
    scenario: 'cleanroom',
    projectName: '半導體無塵室冰水系統',
    fluidKey: 'water',
    diversity: 1.00,
    redundancy: '2+1',
    routeStyle: 'ortho',
    loopFactor: 2,
    showCritical: true,
    showFlowAnim: true,
    showReturn: false,
    showZones: true,
    loopFilter: 'all', // 'all' | 'CHW' | 'CW' | 'SEC' | 'crit' | 'warn'
    schedFilter: 'all',
    schedQuery: '',
    capUnit: 'kW', // 'kW' | 'RT'
    labelMode: 'full', // 'full' | 'dn' | 'off'
    linkFrom: null,    // 「連到…」模式：等待點選目標的來源設備 id
    trimOpen: false,
    toolMode: 'select', // 'select' | 'connect' | 'marquee' | 'pan'
    paletteFilter: 'recommended', // 'recommended' | 'common' | 'all'
    searchQuery: '',
    collapsedCats: {},
    rightTab: 'overview', // 'overview' | 'prop' | 'schedule'
    nodes: [],
    pipes: [],
    selectedNodeIds: new Set(),
    selectedPipeId: null,
    pan: { x: 40, y: 40 },
    zoom: 1,
    history: { past: [], future: [] },
    computed: null,
    testResults: null,
    isDirty: false
  };

  const setOn = (el, on, aria = 'aria-pressed') => { el.classList.toggle('on', on); el.setAttribute(aria, on); };
  const setMenu = (menu, btn, open) => { $(menu).hidden = !open; $(btn).setAttribute('aria-expanded', open); };
  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function showToast(msg, ms, action) {
    const t = $('toast');
    t.textContent = msg;
    if (action) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'toast-act'; b.textContent = action.label;
      b.addEventListener('click', () => { t.classList.remove('show', 'has-act'); action.fn(); });
      t.append(b);
    }
    t.classList.toggle('has-act', Boolean(action));
    t.classList.add('show');
    clearTimeout(showToast._tm);
    showToast._tm = setTimeout(() => t.classList.remove('show', 'has-act'), ms || (action ? 9000 : 2300));
  }

  // 滑鼠按著時先不重畫面板：重畫會換掉按鈕，讓那一下點擊落空
  let pointerHeld = false;
  const waiting = [];
  const releasePointer = () => { pointerHeld = false; setTimeout(() => waiting.splice(0).forEach(fn => fn()), 0); };
  window.addEventListener('pointerdown', () => { pointerHeld = true; }, true);
  window.addEventListener('pointerup', releasePointer, true);
  window.addEventListener('pointercancel', releasePointer, true);
  window.addEventListener('blur', () => { if (pointerHeld) releasePointer(); });
  function whenReleased(fn) { if (pointerHeld) waiting.push(fn); else setTimeout(fn, 0); }

  const snapG = OPS.snap;
  const nodeById = id => state.nodes.find(n => n.id === id);

  // ---- Undo / Redo ----
  function snapshot() {
    return JSON.stringify({
      scenario: state.scenario, projectName: state.projectName, fluidKey: state.fluidKey,
      diversity: state.diversity, redundancy: state.redundancy, loopFactor: state.loopFactor, compact: D.VIEW.compact,
      nodes: state.nodes, pipes: state.pipes
    });
  }
  function pushHistory() {
    const snap = snapshot();
    if (state.history.past[state.history.past.length - 1] === snap) return; // 只點進欄位沒改值，不佔一步
    state.history.past.push(snap);
    if (state.history.past.length > 60) state.history.past.shift();
    state.history.future = [];
    updateHistoryButtons();
  }

  // 與最近一次載入範本/匯入/存檔時相比，圖面是否改過
  let cleanSnap = '';
  function markClean() { cleanSnap = snapshot(); state.isDirty = false; persistState(); }
  // 換掉整張圖之後：一律可以一鍵復原，改過的圖說得更明白
  function replacedToast(msg, wasDirty) {
    showToast(wasDirty ? `${msg}。原圖有未存檔的修改` : msg, 9000, { label: '復原', fn: undo });
  }

  function updateHistoryButtons() {
    $('btnUndo').disabled = state.history.past.length === 0;
    $('btnRedo').disabled = state.history.future.length === 0;
  }

  function stepHistory(from, to, msg) {
    const cur = snapshot();
    let snap = from.pop();
    while (snap === cur && from.length) snap = from.pop();
    if (!snap || snap === cur) { updateHistoryButtons(); return; }
    to.push(cur);
    const { compact, ...data } = JSON.parse(snap);
    const shown = new Set(state.nodes.map(n => n.id)), swapped = !data.nodes.some(n => shown.has(n.id)) || compact !== D.VIEW.compact;
    Object.assign(state, data);
    if (D.VIEW.compact !== compact && state.labelMode !== 'off') state.labelMode = compact ? 'dn' : 'full';
    D.VIEW.compact = compact;
    const ids = new Set(state.nodes.map(n => n.id));
    state.selectedNodeIds = new Set([...state.selectedNodeIds].filter(id => ids.has(id)));
    if (!state.pipes.some(p => p.id === state.selectedPipeId)) state.selectedPipeId = null;
    syncScenarioUI(); syncViewUI();
    updateHistoryButtons();
    recomputeAndRender();
    if (swapped) fitToScreen(); // 換回另一張圖時，原本的視角對不上
    showToast(msg);
  }
  const undo = () => stepHistory(state.history.past, state.history.future, '已復原上一步');
  const redo = () => stepHistory(state.history.future, state.history.past, '已重做');

  // ---- SVG Canvas Rendering ----
  const isLod = () => state.zoom < (D.VIEW.compact ? 0.68 : 0.5);
  let lastLod = null;

  // 平移/縮放只改 transform，跨過簡化門檻才重畫
  function applyView() {
    $('viewportGroup').setAttribute('transform', `translate(${state.pan.x}, ${state.pan.y}) scale(${state.zoom})`);
    $('zoomLabel').textContent = `${Math.round(state.zoom * 100)}%`;
    if (lastLod !== isLod()) { renderPipes(); renderNodes(); }
    positionNodeQuickBar();
    renderMiniView();
  }

  function pipeEnds(p) {
    const pr = state.computed.pipeResults[p.id];
    const a = pr && nodeById(pr.upId), b = pr && nodeById(pr.dnId);
    if (!a || !b) return null;
    const pa = D.getPorts(a), pb = D.getPorts(b);
    const u = pa.find(x => x.id === pr.upPort.id) || pa[0], v = pb.find(x => x.id === pr.dnPort.id) || pb[0];
    return {
      id: p.id, aId: a.id, bId: b.id,
      a: { x: a.x + u.x, y: a.y + u.y, dir: u.dir, key: `${a.id}|${u.id}` },
      b: { x: b.x + v.x, y: b.y + v.y, dir: v.dir, key: `${b.id}|${v.id}` }
    };
  }

  function renderPipes() {
    const comp = state.computed, lod = isLod();
    const ends = state.pipes.map(pipeEnds).filter(Boolean);
    const geoms = RTR.routeAll(ends, state.nodes.map(OPS.box), state.routeStyle);
    state.geoms = geoms;
    const lineK = D.VIEW.compact ? 0.62 : 1;
    let html = '', arrows = '';
    const list = [];
    // 選取/最不利畫在最上層
    const prio = p => (state.selectedPipeId === p.id ? 2 : (state.showCritical && comp.criticalPipeIds.has(p.id) ? 1 : 0));
    const filterOn = state.loopFilter !== 'all';
    const pipeDim = (p, pr, isCrit) => {
      if (!filterOn) return false;
      const f = state.loopFilter;
      if (f === 'crit') return !isCrit;
      if (f === 'warn') return !pr.warning && !pr.dpHigh;
      if (f === 'CW') return pr.loopType !== 'CW';
      if (f === 'SEC') return pr.loopType !== 'PCW' && pr.loopType !== 'TCW';
      if (f === 'CHW') return pr.loopType !== 'CHWS' && pr.loopType !== 'CHWR';
      return false;
    };
    state.pipes.slice().sort((a, b) => prio(a) - prio(b)).forEach(p => {
      const pr = comp.pipeResults[p.id], geom = geoms[p.id];
      if (!pr || !geom) return;
      const isSel = state.selectedPipeId === p.id;
      const isCrit = state.showCritical && comp.criticalPipeIds.has(p.id);
      const dim = pipeDim(p, pr, isCrit) && !isSel ? ' dimmed' : '';
      const sw = HYD.getPipeStroke(pr.dn) * lineK * (lod ? 1.25 : 1);
      const loopMeta = D.LOOP_SYSTEMS[pr.loopType] || D.LOOP_SYSTEMS.CHWS;
      const col = pr.warning ? '#DC2626' : loopMeta.color;
      const line = (c, w, x = '') => `<path d="${geom.d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" ${x}/>`;
      const dash = loopMeta.dash ? `stroke-dasharray="${loopMeta.dash}"` : (pr.isReturn ? 'stroke-dasharray="10 5"' : '');
      let ret = '';
      if (state.showReturn && geom.pts && !pr.isReturn && pr.loopType !== 'BYPASS') {
        const rc = pr.loopType === 'CHWS' ? D.LOOP_SYSTEMS.CHWR.color : loopMeta.color;
        ret = `<path d="${RTR.roundedPath(RTR.offsetPoly(geom.pts, sw / 2 + 2.6), 7)}" fill="none" stroke="${rc}" stroke-width="1.8" stroke-opacity="0.9" stroke-dasharray="6 3" pointer-events="none"/>`;
      }
      html += `<g class="svg-pipe-group${dim}" data-pipe-id="${p.id}">
        ${isCrit ? line('#F59E0B', sw + 7, 'stroke-opacity="0.38"') : ''}${isSel ? line('#2563EB', sw + 9, 'stroke-opacity="0.32"') : ''}
        ${line('#F8FAFC', sw + 3)}
        ${line('#0F172A', 18, 'stroke-opacity="0" class="pipe-hit-glow"')}
        ${line(col, sw, dash)}${ret}
        ${state.showFlowAnim && !lod && pr.flowLpm > 0 && !loopMeta.dash && !pr.isReturn ? line('rgba(255,255,255,0.78)', Math.max(1.4, sw * 0.34), 'class="pipe-flow-anim"') : ''}
      </g>`;
      const lb = labelBox(pr, geom, { isSel, lod });
      if (lb) list.push({ p, pr, geom, lb, o: { isSel, isCrit, dim: Boolean(dim), ink: pr.warning ? '#B91C1C' : loopMeta.ink } });
      if (pr.flowLpm > 0 && !dim) arrows += flowArrow(geom, lb, sw, col);
    });
    placeLabels(list);
    $('pipesLayer').innerHTML = html;
    $('labelsLayer').innerHTML = arrows + list.map(l => pipeLabel(l.p, l.pr, l.lb, l.o)).join('');
  }

  // 標籤尺寸與預設位置；兩台設備靠得近時改用窄版三行
  function labelBox(pr, g, { isSel, lod }) {
    if ((state.labelMode === 'off' || lod) && !isSel && !pr.warning) return null;
    const full = isSel || (state.labelMode === 'full' && (!D.VIEW.compact || g.len > 126));
    const kind = !full ? 'dn' : (g.hor && g.len < 150 && !lod ? 'narrow' : 'full');
    const [w, h] = { dn: [40, 15], narrow: [78, 44], full: [114, 33] }[kind];
    const k = lod ? Math.min(2.2, 0.8 / state.zoom) : 1;
    return { kind, k, flip: Boolean(g.seg && g.seg.b.x < g.seg.a.x), w: w * k, h: h * k, x: g.mx - w * k / 2, y: g.my - h * k / 2 };
  }
  // 壓到設備卡或別的標籤時：先就近挪，再沿管線找空位，還是不行就縮成只有管徑
  function placeLabels(list) {
    const cards = state.nodes.map(OPS.box), placed = [];
    const hit = (a, x, y, b, m) => x < b.x + b.w + m && b.x < x + a.w + m && y < b.y + b.h + m && b.y < y + a.h + m;
    list.sort((a, b) => (b.o.isSel ? 1 : 0) - (a.o.isSel ? 1 : 0)).forEach(({ lb, geom }) => {
      const dy = lb.h + 4, dx = lb.w * 0.6;
      const free = (x, y) => !cards.some(c => hit(lb, x, y, c, 1)) && !placed.some(c => hit(lb, x, y, c, 2));
      const tries = geom.hor
        ? [[0, 0], [dx, 0], [-dx, 0], [0, -dy], [0, dy], [dx, -dy], [-dx, -dy], [dx, dy], [-dx, dy]]
        : [[0, 0], [0, dy], [0, -dy], [0, 2 * dy], [0, -2 * dy], [dx, 0], [-dx, 0]];
      const t = tries.find(([a, b]) => free(lb.x + a, lb.y + b));
      if (t) { lb.x += t[0]; lb.y += t[1]; }
      else {
        const along = [];
        (geom.pts || []).slice(1).forEach((q, i) => {
          const p = geom.pts[i], l = Math.hypot(q.x - p.x, q.y - p.y), n = Math.floor(l / 6);
          for (let k = 0; k <= n; k++) along.push({ x: p.x + (q.x - p.x) * k / Math.max(1, n), y: p.y + (q.y - p.y) * k / Math.max(1, n) });
        });
        const near = c => Math.hypot(c.x - geom.mx, c.y - geom.my);
        along.sort((a, b) => near(a) - near(b));
        const seek = () => {
          const c = along.find(q => free(q.x - lb.w / 2, q.y - lb.h / 2));
          if (c) { lb.x = c.x - lb.w / 2; lb.y = c.y - lb.h / 2; }
          return c;
        };
        if (!seek() && lb.kind !== 'dn') { Object.assign(lb, { kind: 'dn', w: 40 * lb.k, h: 15 * lb.k, x: geom.mx - 20 * lb.k, y: geom.my - 7.5 * lb.k }); seek(); }
      }
      placed.push(lb);
    });
  }
  // 靜態流向箭頭：畫在標籤下游側的管段上，沒空位就省略（窄版標籤內另有箭頭）
  function flowArrow(g, lb, sw, col) {
    let x, y, ang;
    if (g.seg) {
      const { a, b } = g.seg, l = Math.hypot(b.x - a.x, b.y - a.y);
      const cover = lb ? (Math.abs(b.x - a.x) > Math.abs(b.y - a.y) ? lb.w : lb.h) / 2 : 0;
      if (l / 2 < cover + 26) return '';
      const t = 0.5 + (cover + 9) / l;
      x = a.x + (b.x - a.x) * t; y = a.y + (b.y - a.y) * t; ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    } else ({ x, y, ang } = g.arrow);
    const r = Math.max(4.5, sw * 0.95);
    return `<path class="flow-arrow" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(0)})" d="M${-r * 0.8} ${-r} L${r} 0 L${-r * 0.8} ${r} Z" fill="${col}" stroke="#F8FAFC" stroke-width="1.4" stroke-linejoin="round" pointer-events="none"/>`;
  }
  function pipeLabel(p, pr, lb, { isSel, isCrit, dim, ink }) {
    const border = isSel ? '#2563EB' : (pr.warning ? '#DC2626' : (isCrit ? '#F59E0B' : '#CBD5E1'));
    const w = lb.w / lb.k, h = lb.h / lb.k;
    const T = (x, y, a, sz, fw, c, t) => `<text x="${x}" y="${y}" text-anchor="${a}" font-family="JetBrains Mono, monospace" font-size="${sz}" font-weight="${fw}" fill="${c}">${t}</text>`;
    const v = `${pr.v.toFixed(2)} m/s`, dp = `${pr.loopDpKpa.toFixed(1)} kPa`;
    const body = {
      dn: () => T(w / 2, 11, 'middle', 9.5, 700, ink, `DN${pr.dn}`),
      narrow: () => T(7, 12.5, 'start', 10.5, 700, ink, `DN${pr.dn}`) + (pr.flowLpm > 0 ? `<path d="M${w - 17} 9 H${w - 8} M${w - 11.5} 5.8 L${w - 8} 9 L${w - 11.5} 12.2" fill="none" stroke="${ink}" stroke-width="1.5" class="lb-arrow"${lb.flip ? ` transform="rotate(180 ${w - 12.5} 9)"` : ''}/>` : '') +
        T(7, 25, 'start', 9, 600, '#334155', v) + T(7, 37.5, 'start', 9, 700, '#0F172A', dp),
      full: () => T(7, 13.5, 'start', 10.5, 700, ink, `DN${pr.dn}`) + T(w - 7, 13.5, 'end', 9.5, 600, '#334155', v) +
        T(7, 26.5, 'start', 9, 600, '#475569', `${pr.lengthM || 0}m ${pr.loopType}`) + T(w - 7, 26.5, 'end', 9, 700, '#0F172A', dp)
    }[lb.kind]();
    return `<g class="svg-pipe-group${dim ? ' dimmed' : ''}" data-pipe-id="${p.id}" transform="translate(${lb.x.toFixed(1)}, ${lb.y.toFixed(1)}) scale(${lb.k.toFixed(2)})">
      <rect width="${w}" height="${h}" rx="${lb.kind === 'dn' ? 4 : 7}" fill="#FFFFFF" fill-opacity="0.96" stroke="${border}" stroke-width="${isSel || isCrit ? 1.6 : 1}"/>
      ${body}
    </g>`;
  }

  function nodeDimmed(n, comp) {
    const f = state.loopFilter;
    if (f === 'all' || state.selectedNodeIds.has(n.id)) return false;
    if (f === 'crit') return !comp.criticalNodeIds.has(n.id);
    if (f === 'warn') {
      const hasPipeWarn = [...(comp.inEdges[n.id] || []), ...(comp.outEdges[n.id] || [])].some(e => {
        const pr = comp.pipeResults[e.pipe.id]; return pr && (pr.warning || pr.dpHigh);
      });
      return !(hasPipeWarn || comp.orphanIds.includes(n.id) || comp.hxCrossIds.includes(n.id) || comp.freezeIds.includes(n.id) ||
        comp.npshWarnIds?.includes(n.id) || comp.overloadSourceIds?.includes(n.id) || comp.pumpDuty[n.id]?.motorOver ||
        comp.sourceInfo[n.id]?.lowDt || comp.valveAuth?.[n.id]?.lowAuth);
    }
    const loops = [...(comp.inEdges[n.id] || []), ...(comp.outEdges[n.id] || [])].map(e => comp.pipeResults[e.pipe.id]?.loopType).filter(Boolean);
    if (f === 'CW') return !loops.includes('CW') && n.type !== 'COOLING_TOWER';
    if (f === 'SEC') return !loops.includes('PCW') && !loops.includes('TCW');
    if (f === 'CHW') return !loops.includes('CHWS') && !loops.includes('CHWR');
    return false;
  }

  const ZONE_PALETTE = ['#2563EB', '#0F766E', '#7C3AED', '#B45309', '#0369A1', '#4F46E5', '#047857'];
  function renderZones() {
    const layer = $('zonesLayer');
    if (!layer) return;
    if (!state.showZones) { layer.innerHTML = ''; return; }
    const groups = {};
    state.nodes.forEach(n => {
      const z = String(n.zone || '').trim();
      if (!z) return;
      (groups[z] = groups[z] || []).push(n.id);
    });
    const keys = Object.keys(groups);
    if (!keys.length) { layer.innerHTML = ''; return; }
    layer.innerHTML = keys.map((z, i) => {
      const b = OPS.bounds(state, groups[z]);
      const col = ZONE_PALETTE[i % ZONE_PALETTE.length];
      const padX = 24, padT = 34, padB = 20;
      const x = b.x - padX, y = b.y - padT, w = b.w + padX * 2, h = b.h + padT + padB;
      const ks = Math.min(1.7, Math.max(1, 0.85 / state.zoom));
      const maxChars = Math.max(4, Math.floor((w - 28) / (11.2 * ks)));
      const labelTxt = z.length > maxChars ? z.slice(0, maxChars - 1) + '…' : z;
      const tw = Math.min(w - 16, Math.max(70, labelTxt.length * 11 * ks + 22));
      const th = 20 * ks;
      return `<g class="zone-box">
        <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${col}" fill-opacity="0.045" stroke="${col}" stroke-opacity="0.34" stroke-width="1.5" stroke-dasharray="8 5" pointer-events="none"/>
        <g class="zone-pill" data-zone="${escHtml(z)}"><title>點一下全選「${escHtml(z)}」(${groups[z].length} 台)，雙擊聚焦</title>
          <rect x="${x + 12}" y="${y + 8}" width="${tw}" height="${th}" rx="${th / 2}" fill="#FFFFFF" fill-opacity="0.95" stroke="${col}" stroke-opacity="0.55" stroke-width="1.2"/>
          <text x="${x + 22}" y="${y + 8 + th * 0.68}" font-size="${(11 * ks).toFixed(1)}" font-weight="800" fill="${col}">${escHtml(labelTxt)}</text>
        </g>
      </g>`;
    }).join('');
  }

  function renderNodes() {
    const comp = state.computed, lod = isLod();
    lastLod = lod;
    $('nodesLayer').innerHTML = state.nodes.map(n => {
      const svg = CARD.render(n, comp, {
        lod, isSel: state.selectedNodeIds.has(n.id) || (state.linkFrom || []).includes(n.id),
        isCrit: state.showCritical && comp.criticalNodeIds.has(n.id)
      });
      return nodeDimmed(n, comp) ? svg.replace('class="svg-node', 'class="svg-node dimmed') : svg;
    }).join('');
  }

  // 匯出用：以 100% 比例、無選取框、無篩選重畫完整圖面，取完再還原畫面
  function withFullDrawing(fn) {
    const keep = { zoom: state.zoom, ids: state.selectedNodeIds, pipe: state.selectedPipeId, link: state.linkFrom, lf: state.loopFilter };
    Object.assign(state, { zoom: 1, selectedNodeIds: new Set(), selectedPipeId: null, linkFrom: null, loopFilter: 'all' });
    try { renderZones(); renderPipes(); renderNodes(); fn(); }
    finally {
      Object.assign(state, { zoom: keep.zoom, selectedNodeIds: keep.ids, selectedPipeId: keep.pipe, linkFrom: keep.link, loopFilter: keep.lf });
      renderCanvas();
    }
  }

  function renderCanvas() {
    renderZones(); renderPipes(); renderNodes(); applyView();
    renderMini(); renderLegend();
    $('emptyState').hidden = state.nodes.length > 0;
  }

  // 拖曳中：只重走管線、平移被拖的卡片
  let dragRaf = 0;
  function renderDrag(nodes) {
    if (dragRaf) return;
    dragRaf = requestAnimationFrame(() => {
      dragRaf = 0;
      nodes.forEach(n => {
        const g = $('nodesLayer').querySelector(`[data-node-id="${n.id}"]`);
        if (g) g.setAttribute('transform', `translate(${n.x}, ${n.y})`);
      });
      renderZones(); renderPipes(); positionNodeQuickBar(); renderMini();
    });
  }

  function syncZoneDatalist() {
    const dl = $('zoneDatalist');
    if (!dl) return;
    const zs = [...new Set(state.nodes.map(n => String(n.zone || '').trim()).filter(Boolean))];
    dl.innerHTML = zs.map(z => `<option value="${escHtml(z)}">`).join('');
  }
  function renderLegend() {
    syncZoneDatalist();
    const used = new Set(Object.values(state.computed.pipeResults).map(p => p.loopType));
    const hasSec = used.has('PCW') || used.has('TCW');
    const warn = state.computed.totalWarnCount || 0;
    const f = state.loopFilter;
    const btn = (key, label, dot, cls = '') => `<button type="button" class="lg-btn ${cls} ${f === key ? 'on' : ''}" onclick="HF.setLoopFilter('${key}')">${dot ? `<span class="lg-dot" style="background:${dot}"></span>` : ''}${label}</button>`;
    $('legendStrip').innerHTML = [
      btn('all', '全部'),
      used.has('CHWS') || used.has('CHWR') ? btn('CHW', '冰水', D.LOOP_SYSTEMS.CHWS.color) : '',
      used.has('CW') ? btn('CW', '冷卻水', D.LOOP_SYSTEMS.CW.color) : '',
      hasSec ? btn('SEC', '二次/液冷', D.LOOP_SYSTEMS.TCW.color) : '',
      btn('crit', '最不利', '#F59E0B', 'warn'),
      warn ? btn('warn', `告警 ${warn}`, '#DC2626', 'fail') : ''
    ].filter(Boolean).join('');
  }

  // ---- 縮圖導覽 ----
  let miniT = null;
  function renderMini() {
    const el = $('miniMap');
    if (state.nodes.length < 8) { el.style.display = 'none'; miniT = null; return; }
    el.style.display = '';
    const b = OPS.bounds(state, state.nodes.map(n => n.id)), pad = 80;
    miniT = { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
    el.setAttribute('viewBox', `${miniT.x} ${miniT.y} ${miniT.w} ${miniT.h}`);
    el.innerHTML = state.nodes.map(n => { const s = D.getSize(n); return `<rect x="${n.x}" y="${n.y}" width="${s.w}" height="${s.h}" rx="10" fill="${state.selectedNodeIds.has(n.id) ? '#2563EB' : (D.EQUIP_DEFS[n.type] || {}).color}" fill-opacity="${state.selectedNodeIds.has(n.id) ? 1 : 0.55}"/>`; }).join('') + '<rect id="miniView" fill="#2563EB" fill-opacity="0.07" stroke="#2563EB" vector-effect="non-scaling-stroke" stroke-width="1.5"/>';
    renderMiniView();
  }
  function renderMiniView() {
    const v = document.getElementById('miniView');
    if (!v) return;
    const r = $('cadSvg').getBoundingClientRect();
    v.setAttribute('x', -state.pan.x / state.zoom); v.setAttribute('y', -state.pan.y / state.zoom);
    v.setAttribute('width', r.width / state.zoom); v.setAttribute('height', r.height / state.zoom);
    // 整張圖都在畫面內就不需要縮圖，避免擋住設備
    const x0 = -state.pan.x / state.zoom, y0 = -state.pan.y / state.zoom, k = 80;
    const all = miniT && x0 <= miniT.x + k && y0 <= miniT.y + k && x0 + r.width / state.zoom >= miniT.x + miniT.w - k && y0 + r.height / state.zoom >= miniT.y + miniT.h - k;
    $('miniMap').style.visibility = all ? 'hidden' : '';
  }

  // ---- 選取後的浮動工具列 ----
  function positionNodeQuickBar() {
    const bar = $('nodeQuickBar');
    const rect = $('cadSvg').getBoundingClientRect();
    const ids = [...state.selectedNodeIds].filter(nodeById);
    let cx, top, bottom, html;
    const B = (act, label, title = '', cls = '') => `<button type="button" class="nq-btn ${cls}" onclick="HF.${act}" title="${title}">${label}</button>`;
    if (state.linkFrom) { bar.hidden = true; return; }
    if (ids.length > 1) {
      const b = OPS.bounds(state, ids);
      cx = b.x + b.w / 2; top = b.y; bottom = b.y + b.h;
      const types = new Set(ids.map(id => nodeById(id).type));
      const cnt = {}; ids.forEach(id => { const n = nodeById(id); cnt[n.type] = (cnt[n.type] || 0) + 1; });
      const canMerge = Object.entries(cnt).some(([t, c]) => c > 1 && D.canGroup(D.EQUIP_DEFS[t]));
      html = `<span class="nq-cnt">${ids.length} 台</span>
        ${types.size > 1 ? B('chainSelected()', '依序串接', '由左到右，同型成組，一次接好所有管線', 'pri') : ''}
        ${types.size === 1 ? B('startLink()', '全部連到…', '點選一台集管或泵浦，全部一次接上', 'pri') : ''}
        ${B('arrayPrompt(event)', '陣列', '整組往下複製多份並保留對外連線')}
        ${canMerge ? B('mergeSelected()', '合併同型', '同型同規格合成一張 ×N 的卡，省空間') : ''}
        <i class="nq-sep"></i>${B("alignSelected('left')", '左齊', '靠左對齊')}${B("alignSelected('top')", '上齊', '靠上對齊')}${B("alignSelected('vdist')", '等距', '垂直等距')}
        <i class="nq-sep"></i>${B('deleteSelected()', '刪除', 'Del', 'del')}`;
    } else if (ids.length === 1) {
      const n = nodeById(ids[0]), def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU, sz = D.getSize(n);
      cx = n.x + sz.w / 2; top = n.y; bottom = n.y + sz.h;
      const tot = D.dutyUnits(n) + D.standbyUnits(n);
      const vt = def.role === 'terminal' ? valveTypeOf(n) : null;
      html = `${D.canGroup(def) ? `${B(`stepNodeField('${n.id}','qty',-1,1)`, '−', '減少運轉台數')}<span class="nq-qty">×${D.dutyUnits(n)}${D.standbyUnits(n) ? '+' + D.standbyUnits(n) : ''}</span>${B(`stepNodeField('${n.id}','qty',1,1)`, '+', '增加運轉台數')}<i class="nq-sep"></i>` : ''}
        ${B(`openInlineSpec('node','${n.id}')`, '改規格', '雙擊卡片也可直接改規格')}
        ${vt ? B(`toggleNodeValve('${n.id}')`, vt === 'picv' ? 'PICV' : '2WV→PICV', '快速切換控制閥') : ''}
        ${B('startLink()', '連到…', '點選目標設備即自動接到正確接口', 'pri')}${B('arrayPrompt(event)', '陣列', '往下複製多份並保留對外連線')}
        ${tot > 1 ? B('splitSelected()', '展開', '拆成一台一張卡') : ''}${B('duplicateSelected()', '複製', 'Ctrl+D')}${B('deleteSelected()', '刪除', 'Del', 'del')}`;
    } else if (state.selectedPipeId && state.geoms && state.geoms[state.selectedPipeId]) {
      const g = state.geoms[state.selectedPipeId], p = state.pipes.find(x => x.id === state.selectedPipeId);
      cx = g.mx; top = g.my - 20; bottom = g.my + 20;
      html = `${p ? B(`openInlineSpec('pipe','${p.id}')`, `${p.lengthM ?? 15}m · 改管段`, '雙擊管線也可快速改管長與管徑') : ''}${B('insertPrompt(event)', '插入設備', '斷管並串入一台設備', 'pri')}${B('deleteSelected()', '刪除', 'Del', 'del')}`;
    } else { bar.hidden = true; return; }
    if (bar.dataset.html !== html) { bar.innerHTML = html; bar.dataset.html = html; }
    bar.hidden = false;
    const w = bar.offsetWidth, h = bar.offsetHeight;
    const sx = rect.left + state.pan.x + cx * state.zoom;
    const st = rect.top + state.pan.y + top * state.zoom, sb = rect.top + state.pan.y + bottom * state.zoom;
    if (sx < rect.left - 60 || sx > rect.right + 60 || sb < rect.top || st > rect.bottom) { bar.hidden = true; return; }
    // 上方放不下就放下方，並夾在畫布內
    let y = st - 10 - h;
    if (y < rect.top + 52) y = Math.min(sb + 10, rect.bottom - h - 60);
    bar.style.left = `${Math.max(rect.left + 6, Math.min(sx - w / 2, rect.right - w - 6))}px`;
    bar.style.top = `${Math.max(rect.top + 52, y)}px`;
  }

  // ---- Right Inspector & Tabs ----
  // 重畫後把焦點還給同一欄位，連續 Tab 輸入才不會斷
  function renderInspector() {
    const body = $('inspectorBody'), act = document.activeElement;
    const inside = act && body.contains(act);
    const key = inside && (act.id ? `#${act.id}` : (act.dataset.f && act.tagName === 'INPUT' ? `input[data-f="${act.dataset.f}"]${act.dataset.type ? `[data-type="${act.dataset.type}"]` : ''}` : (act.dataset.trimdp ? `input[data-trimdp="${act.dataset.trimdp}"]` : null)));
    const top = body.scrollTop, ctx = inspectorContext();
    drawInspector();
    body.scrollTop = ctx === renderInspector.ctx ? top : 0;
    renderInspector.ctx = ctx;
    if (key) { const e = body.querySelector(key); if (e) { e.focus({ preventScroll: true }); if (e.select && e.tagName === 'INPUT') e.select(); } }
  }
  const inspectorContext = () => `${state.rightTab}|${[...state.selectedNodeIds].join()}|${state.selectedPipeId}`;

  function drawInspector() {
    const comp = state.computed;
    const body = $('inspectorBody');
    const tab = state.rightTab;

    setOn($('tabOverview'), tab === 'overview', 'aria-selected');
    setOn($('tabProp'), tab === 'prop', 'aria-selected');
    setOn($('tabSchedule'), tab === 'schedule', 'aria-selected');

    if (tab === 'prop') {
      if (state.selectedNodeIds.size > 1) { renderBatchInspector(comp, body); return; }
      if (state.selectedNodeIds.size === 1) {
        const node = state.nodes.find(n => n.id === Array.from(state.selectedNodeIds)[0]);
        if (node) { renderNodeInspector(node, comp, body); return; }
      }
      if (state.selectedPipeId) {
        const pipe = state.pipes.find(p => p.id === state.selectedPipeId);
        if (pipe) { renderPipeInspector(pipe, comp, body); return; }
      }
    }
    if (tab === 'schedule') { renderScheduleTab(comp, body); return; }
    if (tab === 'prop') {
      $('inspectorHeader').textContent = '屬性編輯';
      body.innerHTML = `<div class="empty-tip"><b>尚未選取設備或管段</b><p>點一台設備改單台參數；框選多台可一次改整批。</p><button type="button" class="btn primary" onclick="HF.toggleTable(true)">開啟設備表</button></div>`;
      return;
    }
    renderOverviewTab(comp, body);
  }

  function pumpTotalShaft(comp) {
    return Object.values(comp.pumpDuty).reduce((s, p) => s + p.shaftKw * p.duty, 0);
  }

  function dpBar(bp) {
    const tot = Math.max(0.001, bp.totalKpa);
    const seg = [
      { v: bp.pipeDpKpa, c: '#2563EB', l: '管網' },
      { v: bp.equipDpKpa - bp.trimDpKpa, c: '#0F766E', l: '設備' },
      { v: bp.trimDpKpa, c: '#D97706', l: '閥件' }
    ];
    return seg.map(s => `<span style="flex:${Math.max(0, s.v) / tot};background:${s.c}" title="${s.l} ${s.v.toFixed(1)} kPa"></span>`).join('');
  }

  // 供水溫不同的熱源不能併成一組選型，改逐組列出
  function plantSizingRows(comp) {
    const ps = HYD.plantSizing(state.nodes, comp);
    if (ps.split) {
      return ps.sources.map(s => `<div class="cp-step"><span>${escHtml(s.tag)}（${s.supT.toFixed(0)}°C）</span><b class="mono" style="color:var(--accent);">${s.duty}運${s.standby}備 × ${s.rt} RT</b></div>`).join('') +
        '<div class="cp-step"><span>冰水泵組</span><b>各系統分開選，見下方摘要</b></div>';
    }
    return `<div class="cp-step"><span>建議冰水主機</span><b class="mono" style="color:var(--accent);">${comp.dutyN + comp.standbyN} 台 × ${comp.unitChillerRt} RT (${comp.dutyN}運${comp.standbyN}備)</b></div>
          <div class="cp-step"><span>${comp.decBestPath.totalKpa > 0 ? '建議一次側泵組' : '建議冰水泵組'}</span><b class="mono">${Math.round(comp.flowPerPumpLpm)} LPM · ${comp.designHeadM.toFixed(1)}m · ${D.motorText(comp.recMotorKw, comp.recMotorOver)}</b></div>`;
  }

  function equipSummaryHtml(comp) {
    const srcRows = state.nodes.filter(n => comp.sourceInfo[n.id]).map(n => {
      const s = comp.sourceInfo[n.id], t = comp.temps[n.id] || {};
      return `<tr class="clickable" onclick="HF.selectNode('${n.id}')"><td><b>${escHtml(n.tag)}</b></td><td class="r mono">${Math.round(s.unitRt)} RT${s.units + s.standby > 1 ? `×${s.units}${s.standby ? '+' + s.standby : ''}` : ''}</td><td class="r mono">${s.cop ? Math.round(s.kwe) + ' kWe' : '—'}</td><td class="r mono ${s.lowDt ? 'txt-warn' : ''}">${s.actualDt != null ? 'ΔT ' + s.actualDt.toFixed(1) : '—'}</td></tr>`;
    }).join('');
    const pumpRows = state.nodes.filter(n => comp.pumpDuty[n.id]).map(n => {
      const p = comp.pumpDuty[n.id], df = comp.divFactorByNode[n.id];
      const divTag = state.diversity < 1 && df != null && !p.isStandby ? (df < 1 ? ` <small style="color:var(--muted);">×${Math.round(df * 100)}%</small>` : ' <small style="color:var(--muted);">100%</small>') : '';
      return `<tr class="clickable" onclick="HF.selectNode('${n.id}')"><td><b>${escHtml(n.tag)}</b></td><td class="r mono">${p.isStandby ? '備用' : `${Math.round(p.perLpm)}×${p.duty}${p.standby ? '+' + p.standby : ''}${divTag}`}</td><td class="r mono">${p.isStandby ? '—' : p.headM.toFixed(1) + ' m'}</td><td class="r mono ${p.motorOver || p.npshWarn ? 'txt-warn' : ''}">${p.isStandby ? '備用' : D.motorText(p.motorKw, p.motorOver)}${p.npshWarn ? ' ⚠' : ''}</td></tr>`;
    }).join('');
    if (!srcRows && !pumpRows) return '';
    return `<div class="panel-box">
        <div class="panel-box-h"><span>設備運轉摘要</span><span class="hint">點列可選取</span></div>
        ${srcRows ? `<div class="tbl-x"><table class="mini-tbl"><thead><tr><th>熱源</th><th class="r">負荷</th><th class="r">耗電</th><th class="r">實測 ΔT</th></tr></thead><tbody>${srcRows}</tbody></table></div>` : ''}
        ${pumpRows ? `<div class="tbl-x"><table class="mini-tbl"><thead><tr><th>泵浦</th><th class="r">LPM×台</th><th class="r">揚程</th><th class="r">馬達</th></tr></thead><tbody>${pumpRows}</tbody></table></div>` : ''}
      </div>`;
  }

  const freezeText = comp => comp.fluid.key === 'water'
    ? '純水供水低於 4°C，蒸發器有結冰破管風險。請提高供水溫度或改用乙二醇。'
    : `${comp.fluid.label} 凍結點約 ${comp.fluid.freeze}°C，供水溫已低於建議下限 ${comp.fluid.minSup}°C。請提高供水溫度或濃度。`;
  const crossText = (comp, id) => {
    const t = comp.temps[id];
    return `一次側回水 ${fx1(t.ret)}°C 不低於二次側回水 ${fx1(t.secRet)}°C，熱量傳不過去。請降低一次側 ΔT，或提高二次側溫度與 ΔT。`;
  };
  const loopOf = (comp, id) => comp.waterLoops.find(L => L.exp && L.nodeIds.includes(id) && L.volM3 > 0);
  // 會讓數字不可信的問題放在面板最上方
  function alertsHtml(comp) {
    const link = id => `<button type="button" class="link-btn" onclick="HF.locateNode('${id}')">${escHtml(comp.nodeMap[id].tag)}</button>`;
    const box = (cls, title, text) => `<div class="alert ${cls}"><b>${title}：</b>${text}</div>`;
    const over = Object.keys(comp.pumpDuty).filter(id => comp.pumpDuty[id].motorOver);
    return [
      comp.hasCycle && box('fail', '供水管接成環路', `${[...comp.cycleNodeIds].map(link).join('、')}。環路內流量無法計算，請檢查管線方向或改接回水口。`),
      comp.orphanCount > 0 && box(comp.orphanKw > 0 ? 'fail' : 'warn', `${comp.orphanCount} 台設備未連線`, `${comp.orphanKw > 0 ? `末端負荷 ${fx0(comp.orphanKw)} kW 沒有計入系統。` : ''}<button type="button" class="link-btn" onclick="HF.selectOrphans()">全部選取</button>`),
      ...comp.hxCrossIds.map(id => box('fail', '板換溫度交叉', `${link(id)} ${crossText(comp, id)}`)),
      comp.overloadSourceIds?.length && box('fail', '主機超載', `${comp.overloadSourceIds.map(link).join('、')} 超過額定 RT。<button type="button" class="link-btn" onclick="HF.applyAllSuggestedRt()">一鍵套用建議 RT</button>`),
      comp.freezeIds.length && box('fail', '凍結風險', `${comp.freezeIds.map(link).join('、')} ${freezeText(comp)}`),
      comp.npshWarnIds?.length && box('fail', '冷卻水泵 NPSHa 氣蝕風險', `${comp.npshWarnIds.map(link).join('、')} 有效汽蝕餘量不足 1.0 m，請降低吸程或減少吸入管損。`),
      over.length && box('fail', '馬達超過 400 kW', `${over.map(link).join('、')}。請增加並聯台數或改高壓馬達。`),
      comp.missingReturnWarn && box('warn', '單程 ×1 但沒有畫回水管', '揚程只含供水管，約少算一半管損。請補畫回水管，或切回「供回 ×2」。')
    ].filter(Boolean).join('');
  }

  function renderOverviewTab(comp, body) {
    const scen = SCN.SCENARIOS[state.scenario] || SCN.SCENARIOS.cleanroom;
    $('inspectorHeader').textContent = `初步設計儀表板 · ${scen.short}`;
    const bp = comp.bestPath;
    const tankEstimate = scen.tankMode === 'buffer'
      ? { label: '5 分鐘應急蓄冷緩衝水槽', val: `${((comp.designLpm * 5) / 1000).toFixed(1)} m³`, sub: `依設計流量 ${Math.round(comp.designLpm)} LPM × 5 min` }
      : HYD.expansionSummary(comp);

    body.innerHTML = `
      ${alertsHtml(comp)}
      <div class="basis-bar">
        <div class="basis-meta"><span>${scen.tempBasis}</span><span title="ρ ${comp.fluid.rho.toFixed(0)} kg/m³ · cp ${comp.fluid.cp.toFixed(3)} · μ ${(comp.fluid.mu * 1000).toFixed(2)} mPa·s">${comp.fluid.label.replace(' Water', '')} · 平均 ${comp.fluid.tC.toFixed(1)}°C</span></div>
        <div class="basis-row">
          <div>
            <label style="font-size:10.5px;font-weight:700;color:var(--muted);display:block;margin-bottom:2px;">同時使用率 Diversity</label>
            <select id="selDiversity" class="sel-sm">
              <option value="0.75" ${state.diversity===0.75?'selected':''}>0.75 (一般辦公)</option>
              <option value="0.85" ${state.diversity===0.85?'selected':''}>0.85 (標準大樓)</option>
              <option value="0.90" ${state.diversity===0.90?'selected':''}>0.90 (商場百貨)</option>
              <option value="1.00" ${state.diversity===1.00?'selected':''}>1.00 (24h/無塵/IDC)</option>
            </select>
          </div>
          <div>
            <label style="font-size:10.5px;font-weight:700;color:var(--muted);display:flex;justify-content:space-between;margin-bottom:2px;"><span>選型試算冗餘</span><button type="button" class="link-btn" onclick="HF.syncRedundancyToPlant()" title="不自動覆蓋，點此才同步到圖面主機與主泵">套用到圖面</button></label>
            <select id="selRedundancy" class="sel-sm">
              <option value="2+1" ${state.redundancy==='2+1'?'selected':''}>2 運 1 備 (2+1)</option>
              <option value="3+1" ${state.redundancy==='3+1'?'selected':''}>3 運 1 備 (3+1)</option>
              <option value="1+1" ${state.redundancy==='1+1'?'selected':''}>1 運 1 備 (1+1)</option>
              <option value="2+0" ${state.redundancy==='2+0'?'selected':''}>2 台並聯 (無備援)</option>
            </select>
          </div>
        </div>
      </div>

      <div class="kpi-2x2">
        <div class="kpi-mini accent">
          <div class="k">設計冷卻能力 (${Math.round(state.diversity * 100)}%)</div>
          <div class="v">${Math.round(comp.designKw).toLocaleString()} <small style="font-size:11px;">kW</small></div>
          <div class="s">${comp.designRt.toFixed(0)} RT ${state.diversity < 1 ? `(總裝 ${comp.grossRt.toFixed(0)} RT)` : ''}</div>
        </div>
        <div class="kpi-mini">
          <div class="k">系統設計總流量</div>
          <div class="v">${Math.round(comp.designLpm).toLocaleString()} <small style="font-size:11px;">LPM</small></div>
          <div class="s">${(comp.designLpm * 0.06).toFixed(1)} m³/h${state.diversity < 1 ? ` · 含使用率 ${Math.round(state.diversity * 100)}%` : ''}</div>
        </div>
        <div class="kpi-mini warn">
          <div class="k">一次側最不利揚程 (+15%)</div>
          <div class="v">${comp.designHeadM.toFixed(1)} <small style="font-size:11px;">${comp.headUnit}</small></div>
          <div class="s">${comp.designHeadKpa.toFixed(1)} kPa${comp.decBestPath.totalKpa > 0 ? ` · 二次側 ${(comp.decBestPath.totalKpa * 1.15 / (comp.fluid.rho * 9.80665 / 1000)).toFixed(1)} m` : ''}</div>
        </div>
        <div class="kpi-mini">
          <div class="k">主機耗電 (壓縮機)</div>
          <div class="v">${Math.round(comp.chillerKwe).toLocaleString()} <small style="font-size:11px;">kWe</small></div>
          <div class="s">${comp.chillerKwPerRt != null ? comp.chillerKwPerRt.toFixed(3) : '—'} kW/RT · 泵軸 ${pumpTotalShaft(comp).toFixed(1)} kW</div>
        </div>
      </div>

      <div class="panel-box">
        <div class="panel-box-h"><span>主機房初步選型建議 (Plant Sizing)</span><span class="mono" style="color:var(--accent);">${state.redundancy}</span></div>
        <div class="panel-box-b">
          ${plantSizingRows(comp)}
          <div class="cp-step"><span>${tankEstimate.label}</span><b class="mono">${tankEstimate.val}</b></div>
          <div style="font-size:10px;color:var(--muted);margin-top:4px;">${tankEstimate.sub}</div>
        </div>
      </div>

      ${equipSummaryHtml(comp)}

      <div class="panel-box">
        <div class="panel-box-h"><span>最不利迴路 &amp; 工程規範檢核</span><span class="mono" style="color:var(--warn-ink);">${bp.totalKpa.toFixed(1)} kPa</span></div>
        <div class="panel-box-b">
          <div class="dp-bar">${dpBar(bp)}</div>
          <div class="cp-step"><span><i class="dp-dot" style="background:#2563EB"></i>管網 (含供回 ×${state.loopFactor})</span><b class="mono">${bp.pipeDpKpa.toFixed(1)} kPa</b></div>
          <div class="cp-step"><span><i class="dp-dot" style="background:#0F766E"></i>設備本體內阻</span><b class="mono">${(bp.equipDpKpa - bp.trimDpKpa).toFixed(1)} kPa</b></div>
          <div class="cp-step"><span><i class="dp-dot" style="background:#D97706"></i>內建閥件</span><b class="mono">${bp.trimDpKpa.toFixed(1)} kPa</b></div>
          ${comp.decBestPath.totalKpa > 0 ? `<div class="cp-step"><span>二次泵側（水槽/分離器後）迴路壓損</span><b class="mono">${comp.decBestPath.totalKpa.toFixed(1)} kPa</b></div>` : ''}
          ${comp.secBestPath.totalKpa > 0 ? `<div class="cp-step"><span>二次側 (PHE/CDU) 迴路壓損</span><b class="mono">${comp.secBestPath.totalKpa.toFixed(1)} kPa</b></div>` : ''}
          <div style="font-size:10.5px;color:var(--muted);margin:5px 0 8px;">路徑：${bp.chain.map(c => escHtml(c.tag)).join(' → ') || '—'}</div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            <span class="check-pill ${comp.overloadCount===0?'pass':'fail'}">${comp.overloadCount===0?'流速全數合規':`流速超標 ${comp.overloadCount} 條`}</span>
            <span class="check-pill ${comp.dpHighCount===0?'pass':'warn'}">${comp.dpHighCount===0?'比摩阻 ≤ 400 Pa/m':`高摩阻 ${comp.dpHighCount} 條`}</span>
            ${comp.balanceCount > 0 ? `<span class="check-pill warn">需水力平衡 ${comp.balanceCount} 支路</span>` : ''}
            ${comp.lowAuthCount > 0 ? `<span class="check-pill fail">閥權度不足 ${comp.lowAuthCount} 處</span>` : (comp.cautionAuthCount > 0 ? `<span class="check-pill ok-soft">閥權度 30–50%：${comp.cautionAuthCount} 處</span>` : '')}
            ${comp.lowDtCount > 0 ? `<span class="check-pill warn">低 ΔT 熱源 ${comp.lowDtCount} 台</span>` : ''}
          </div>
          ${(comp.lowAuthCount > 0 || comp.cautionAuthCount > 0) ? `<div class="qfix-bar">
            <button type="button" class="qfix-btn" onclick="HF.fixAllLowAuth('picv')">一鍵低 β 改用 PICV</button>
            <button type="button" class="qfix-btn warn" onclick="HF.fixAllLowAuth('dp')">自動調高 2WV ΔP 達 50%</button>
          </div>` : ''}
        </div>
      </div>
    `;

    $('selDiversity').addEventListener('change', e => { pushHistory(); state.diversity = parseFloat(e.target.value) || 1; recomputeAndRender(); });
    $('selRedundancy').addEventListener('change', e => { pushHistory(); state.redundancy = e.target.value; recomputeAndRender(); });
  }

  // ---- 設備屬性面板 (v9：依設備類型分區 + 內建閥件) ----
  const fx1 = v => (v == null || !Number.isFinite(v)) ? '—' : v.toFixed(1);
  const fx0 = v => Math.round(v || 0).toLocaleString();

  function numField(field, label, value, unit, step, opts = {}) {
    // 手動覆寫中的欄位：保留原本 hint（例如「建議 RT」）並附加「恢復自動」
    const autoBtn = opts.allowEmpty && value !== '' && value != null ? `<button type="button" class="link-btn" data-act="auto" data-f="${field}">恢復自動</button>` : '';
    const hintHtml = [opts.hint, autoBtn].filter(Boolean).join(' · ');
    const ph = opts.placeholder != null ? `placeholder="${escHtml(opts.placeholder)}"` : '';
    const unitEl = opts.unitToggle ? `<button type="button" class="cap-unit-btn" onclick="HF.toggleCapUnit()" title="點擊切換 kW / RT 輸入">${unit}</button>` : `<span class="u">${unit}</span>`;
    return `
      <div class="field">
        <label><span>${label}</span>${hintHtml ? `<span class="hint">${hintHtml}</span>` : ''}</label>
        <div class="iw">
          <input type="number" class="mono" data-f="${field}" data-kind="${opts.int ? 'int' : 'float'}" data-min="${opts.min ?? 0}" min="${opts.min ?? 0}" ${opts.max != null ? `data-max="${opts.max}" max="${opts.max}"` : ''} aria-label="${label}" ${opts.allowEmpty ? 'data-empty="1"' : ''} step="${step}" value="${value ?? ''}" ${ph}>
          <div class="stepper">
            <button type="button" data-act="step" data-f="${field}" data-d="${step}" data-min="${opts.min ?? 0}" data-max="${opts.max ?? ''}" tabindex="-1">▲</button>
            <button type="button" data-act="step" data-f="${field}" data-d="${-step}" data-min="${opts.min ?? 0}" data-max="${opts.max ?? ''}" tabindex="-1">▼</button>
          </div>
          ${unitEl}
        </div>
      </div>`;
  }

  function nodeResultsHtml(n, def, comp) {
    const lpm = comp.nodeTotalOutLpm[n.id] || 0;
    const t = comp.temps[n.id] || {};
    const L = comp.nodeLossInfo[n.id] || { equip: 0, trimKpa: 0, total: 0 };
    const k = (cls, key, val, sub) => `<div class="kpi-mini ${cls}"><div class="k">${key}</div><div class="v">${val}</div><div class="s">${sub}</div></div>`;
    const u = s => `<small style="font-size:11px;">${s}</small>`;
    const tt = (t.sup != null && t.ret != null) ? `${fx1(t.sup)} → ${fx1(t.ret)} °C` : '供回水溫 —';
    const divTxt = comp.divFactorByNode[n.id] < 1 ? ` · 含使用率 ${Math.round(comp.divFactorByNode[n.id] * 100)}%` : '';

    if (def.role === 'source') {
      const si = comp.sourceInfo[n.id] || {};
      const dtTxt = si.actualDt != null ? `實際 ΔT ${fx1(si.actualDt)} / 設計 ${fx1(si.designDt)}` : '';
      return `<div class="kpi-2x2">
        ${k('accent', si.units > 1 ? `單台負荷 (×${si.units} 並聯)` : '分攤冷凍負荷', `${fx0(si.unitRt)} ${u('RT')}`, `${si.units > 1 ? '合計 ' : ''}${fx0(si.loadKw)} kW${si.loadPct != null ? ` · 負載率 ${Math.round(si.loadPct)}%` : ''}`)}
        ${k('', '冰水流量', `${fx0(lpm)} ${u('LPM')}`, tt + divTxt)}
        ${si.cop ? k('', '壓縮機耗電', `${fx0(si.kwe)} ${u('kWe')}`, `${si.kwPerRt.toFixed(3)} kW/RT · COP ${si.cop}`) : k('', '熱源型式', '免壓縮機', '不計壓縮機耗電')}
        ${si.cwLpm ? k('', '冷凝器冷卻水', `${fx0(si.cwLpm)} ${u('LPM')}`, `排熱 ${fx0(si.condKw)} kW${comp.auxInfo[n.id] ? ` · 冷凝器+閥件 ${fx1(comp.auxInfo[n.id].total)} kPa` : ''}`) : k(si.lowDt ? 'warn' : '', '回水溫差', si.actualDt != null ? `${fx1(si.actualDt)} ${u('°C')}` : '—', dtTxt)}
      </div>
      ${comp.freezeIds.includes(n.id) ? `<div class="alert fail"><b>凍結風險：</b>${freezeText(comp)}</div>` : ''}
      ${si.lowDt ? `<div class="alert warn"><b>低 ΔT：</b>${dtTxt} °C（&lt; 80%）。多為並聯熱源供水溫不同而混水，或末端 ΔT 小於主機設計值。</div>` : ''}
      ${si.loadPct != null && si.loadPct > 100 ? `<div class="alert fail"><b>超載：</b>單台分攤 ${fx0(si.unitRt)} RT 超過額定 ${fx0(si.capRt)} RT。${si.sugRt ? ` <button type="button" class="link-btn" data-act="set-cap" data-v="${si.sugRt}">一鍵設為建議 ${si.sugRt} RT</button>` : ''}</div>` : ''}`;
    }
    if (def.cat === 'cat_pump') {
      const pd = comp.pumpDuty[n.id];
      if (!pd) return '';
      return `<div class="kpi-2x2">
        ${k('accent', '單台流量', `${fx0(pd.perLpm)} ${u('LPM')}`, `${(pd.perLpm * 0.06).toFixed(1)} m³/h · ${pd.duty} 運${pd.standby ? ` ${pd.standby} 備` : ''}${divTxt}`)}
        ${k('warn', pd.isManual ? '揚程 (手動)' : (pd.staticKpa ? '揚程 (摩擦 +15% + 靜揚程)' : '揚程 (路徑 +15%)'), `${fx1(pd.headM)} ${u(pd.headUnit)}`, `${fx1(pd.headKpa)} kPa · 路徑 ${fx1(pd.pathKpa)}${pd.staticKpa ? ` · 靜 ${fx1(pd.staticKpa)}` : ''} kPa`)}
        ${k('', '軸功率', `${pd.shaftKw.toFixed(2)} ${u('kW')}`, `η泵 ${Math.round(pd.eta * 100)}%`)}
        ${k('', '建議馬達 (IEC)', `${pd.motorOver ? '＞' : ''}${pd.motorKw} ${u('kW')}`, '軸功率 ×1.15 餘裕')}
      </div>
      ${pd.npshaM != null ? `<div class="panel-box" style="margin-top:6px;"><div class="panel-box-h"><span>冷卻水泵 NPSHa 氣蝕檢核</span><span class="check-pill ${pd.npshWarn ? 'fail' : 'pass'}">${pd.npshWarn ? '裕度不足' : '正常'}</span></div><div class="panel-box-b"><div class="cp-step"><span>NPSHa / NPSHr</span><b class="mono">${pd.npshaM.toFixed(2)} / ${pd.npshrM.toFixed(1)} m</b></div><div class="cp-step"><span>安全裕度 (需 ≥1.0m)</span><b class="mono">${pd.npshMarginM.toFixed(2)} m · Pv ${pd.pvKpa.toFixed(2)} kPa</b></div></div></div>` : ''}
      ${pd.motorOver ? '<div class="alert fail"><b>馬達超過 400 kW：</b>已超出 IEC 低壓標準級距，請增加並聯台數或改高壓馬達。</div>' : ''}`;
    }
    if (def.role === 'hx') {
      const hi = comp.hxInfo[n.id], ax = comp.auxInfo[n.id];
      return `${hi?.cross ? `<div class="alert fail"><b>溫度交叉：</b>${crossText(comp, n.id)}</div>` : ''}<div class="kpi-2x2">
        ${k('accent', '一次側流量', `${fx0(lpm)} ${u('LPM')}`, tt)}
        ${k('', '二次側熱量', `${fx0(comp.hxSecKw[n.id])} ${u('kW')}`, `${((comp.hxSecKw[n.id] || 0) / 3.51685).toFixed(1)} RT${hi?.lmtd ? ` · LMTD ${hi.lmtd.toFixed(2)} K` : ''}`)}
        ${k('', '二次側流量', `${fx0(comp.hxSecLpm[n.id])} ${u('LPM')}`, t.secSup != null ? `${fx1(t.secSup)} → ${fx1(t.secRet)} °C` : '二次側未接')}
        ${k('warn', '設備損失 一次 / 二次', `${fx1(L.total)} / ${ax ? fx1(ax.total) : '—'} ${u('kPa')}`, `閥件 ${fx1(L.trimKpa)} / ${ax ? fx1(ax.trim) : '—'} kPa`)}
      </div>`;
    }
    if (n.type === 'BUFFER_TANK') {
      const ti = comp.tankInfo[n.id] || {};
      return `<div class="kpi-2x2">
        ${k('accent', '有效容積', `${fx1(ti.volM3)} ${u('m³')}`, ti.isAuto ? `自動：${def.holdMin} min × 流量` : '手動指定')}
        ${k('', '滯留時間', `${fx1(ti.holdMin)} ${u('min')}`, `${fx0(ti.lpm)} LPM`)}
      </div>`;
    }
    if (n.type === 'COOLING_TOWER') {
      return `<div class="kpi-2x2">
        ${k('accent', '排熱量', `${fx0(comp.cwKwByNode[n.id])} ${u('kW')}`, '由連接主機冷凝器推算')}
        ${k('', '冷卻水量', `${fx0(comp.cwLpmByNode[n.id])} ${u('LPM')}`, `${((comp.cwLpmByNode[n.id] || 0) * 0.06).toFixed(1)} m³/h`)}
        ${(ti => k('', '進 / 出水溫', ti?.range != null ? `${fx1(ti.ret)}/${fx1(ti.sup)} ${u('°C')}` : '—', ti?.range != null ? `溫差 ${fx1(ti.range)}°C（由排熱與水量反算）` : '尚未接主機'))(comp.towerInfo[n.id])}
        ${k('warn', '摩擦損失 + 靜揚程', `${fx1(L.total)} ${u('kPa')}`, `噴頭 ${fx1(L.equip)} + 閥件 ${fx1(L.trimKpa)} · 靜揚程 ${fx1(Number(n.staticLiftM ?? def.staticLiftM))} m`)}
      </div>`;
    }
    if (n.type === 'EXP_TANK') {
      const lp = loopOf(comp, n.id), x = lp?.exp;
      if (!x) return '<div class="alert warn"><b>尚未接到系統：</b>把水箱接到冰水管路後，依該迴路水量計算容積。</div>';
      return `${x.ok ? '' : '<div class="alert fail"><b>壓力設定錯誤：</b>最高壓力必須大於初充壓力，氣囊才有作用空間。</div>'}<div class="kpi-2x2">
        ${k('accent', '建議水箱容積', `${x.ok ? fx0(Math.ceil(x.tankL)) : '—'} ${u('L')}`, x.ok ? `系統水量的 ${(x.ratio * 100).toFixed(2)}%` : '')}
        ${k('', '膨脹水量', `${fx1(x.expandL)} ${u('L')}`, `${fx1(x.t1)} → ${fx1(x.t2)} °C`)}
        ${k('', '迴路水量', `${fx1(lp.volM3)} ${u('m³')}`, `管網 ${fx1(lp.pipeM3)} + 水槽 ${fx1(lp.tankM3)}`)}
        ${k('', '有效接受率', `${(x.accept * 100).toFixed(0)} ${u('%')}`, `${fx0(x.fillKpa)} → ${fx0(x.maxKpa)} kPa 錶壓`)}
      </div>`;
    }
    const sizing = HYD.selectAutoPipeSize(lpm, D.MATERIALS.steel, comp.fluid);
    const va = comp.valveAuth?.[n.id], bb = comp.branchBalance?.[n.id];
    const termExtra = (va || bb) ? `<div class="panel-box" style="margin-top:6px;">
      <div class="panel-box-h"><span>支路平衡與控制閥選型</span><span class="check-pill ${va?.lowAuth ? 'fail' : (va?.cautionAuth ? 'ok-soft' : 'pass')}">${va ? (va.isPicv ? 'PICV' : `β ${Math.round(va.authority * 100)}%`) : (bb.status === 'index' ? '最不利' : (bb.status === 'balance' ? '需平衡' : 'OK'))}</span></div>
      <div class="panel-box-b">
        ${bb ? `<div class="cp-step"><span>多餘壓頭 (${escHtml(bb.loopLabel)})</span><b class="mono">${bb.status === 'index' ? '0.0 kPa (基準)' : `${bb.excessKpa.toFixed(1)} kPa`}</b></div>` : ''}
        ${va ? `<div class="cp-step"><span>單台控制閥 Cv / Kv</span><b class="mono">Cv ${va.cv.toFixed(1)} · Kv ${va.kv.toFixed(1)}</b></div>
          <div class="cp-step"><span>閥權度 β (優良 ≥50% / 下限 30%)</span><b class="mono ${va.lowAuth ? 'bad' : (va.cautionAuth ? 'txt-warn' : '')}">${Math.round(va.authority * 100)}% (${va.isPicv ? 'PICV' : `ΔP ${va.valveDpKpa} kPa`})</b></div>
          <div class="qfix-bar">
            <div class="seg-sm"><button type="button" class="${!va.isPicv ? 'on' : ''}" onclick="HF.setNodeValve('${n.id}','cv2')">2WV</button><button type="button" class="${va.isPicv ? 'on' : ''}" onclick="HF.setNodeValve('${n.id}','picv')">PICV</button></div>
            ${!va.isPicv && va.authority < 0.5 ? `<button type="button" class="qfix-btn warn" onclick="HF.setNodeValveDp('${n.id}','cv2',${va.recDpKpa})">設 ΔP=${va.recDpKpa} kPa (β=50%)</button>` : ''}
          </div>` : ''}
      </div>
    </div>` : '';
    return `<div class="kpi-2x2">
      ${k('accent', def.role === 'terminal' ? '設計流量' : '通過流量', `${fx0(lpm)} ${u('LPM')}`, `建議口徑 DN${sizing.dn}`)}
      ${def.role === 'terminal'
        ? k('', '冷卻負荷', `${fx0((Number(n.kw) || 0) * (Number(n.qty) || 1))} ${u('kW')}`, tt)
        : k('', '設備損失', `${fx1(L.total)} ${u('kPa')}`, `本體 ${fx1(L.equip)} + 閥件 ${fx1(L.trimKpa)}`)}
    </div>${termExtra}`;
  }

  function valveTypeOf(n) {
    const d = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU, t = TRIM.getTrim(n, d);
    if ((Number(t.in?.picv) || 0) + (Number(t.out?.picv) || 0) > 0) return 'picv';
    if ((Number(t.in?.cv2) || 0) + (Number(t.out?.cv2) || 0) > 0) return 'cv2';
    return 'none';
  }
  function applyValveType(n, val) {
    const d = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU, tr = TRIM.getTrim(n, d);
    const out = { ...tr.out }, inn = { ...tr.in };
    delete out.cv2; delete out.picv; delete inn.cv2; delete inn.picv;
    if (val === 'picv') { out.picv = 1; delete out.bal; }
    else if (val === 'cv2') { out.cv2 = 1; if (!out.bal) out.bal = 1; }
    n.trim = { in: inn, out }; delete n.valvePkg;
  }

  function trimEditorHtml(n, def, comp) {
    const trim = TRIM.getTrim(n, def);
    const L = comp.nodeLossInfo[n.id];
    const sideHtml = (s, title) => {
      const res = L ? L.trim[s] : { rows: [], kpa: 0 };
      const rowMap = {};
      (res.rows || []).forEach(r => { rowMap[r.key] = r; });
      const active = TRIM.ORDER.filter(k => Number(trim[s][k]) > 0);
      const inactive = TRIM.ORDER.filter(k => !(Number(trim[s][k]) > 0));
      const rows = active.map(key => {
        const it = TRIM.ITEMS[key], cnt = Number(trim[s][key]) || 0, r = rowMap[key];
        const kTxt = it.kind === 'K' ? (r ? `K${r.K}` : `K${it.K}`) : (it.kind === 'dp' ? '' : '0');
        return `<div class="trim-row on">
          <button type="button" class="trim-tog" data-act="trim-toggle" data-side="${s}" data-key="${key}" title="移除 ${escHtml(it.name)}">
            <svg width="14" height="12" viewBox="0 0 12 10">${TRIM.GLYPH[key]}</svg><span>${escHtml(it.name)}</span>
          </button>
          <div class="trim-cnt">
            <button type="button" data-act="trim-step" data-side="${s}" data-key="${key}" data-d="-1">−</button>
            <b class="mono">${cnt}</b>
            <button type="button" data-act="trim-step" data-side="${s}" data-key="${key}" data-d="1">+</button>
          </div>
          ${it.kind === 'dp'
            ? `<div class="trim-dp"><input type="number" class="mono" data-trimdp="${key}" min="0" step="1" value="${TRIM.itemDp(n, key)}"><span>kPa</span></div>`
            : `<span class="trim-k mono">${kTxt}${r ? ` · ${r.kpa.toFixed(2)}` : ''}</span>`}
        </div>`;
      }).join('');
      const addChips = inactive.map(key => `<button type="button" class="trim-add" data-act="trim-toggle" data-side="${s}" data-key="${key}" title="${escHtml(TRIM.ITEMS[key].note)}">+ ${escHtml(TRIM.ITEMS[key].short)}</button>`).join('');
      return `<div class="trim-col"><div class="trim-col-h"><span>${title}</span><b class="mono">${res.kpa.toFixed(1)} kPa</b></div>${rows || '<div class="hint" style="padding:3px 0;">無閥件</div>'}${addChips ? `<div class="trim-add-chips">${addChips}</div>` : ''}</div>`;
    };
    const inPr = comp.inEdges[n.id]?.[0] ? comp.pipeResults[comp.inEdges[n.id][0].pipe.id] : null;
    const summaryRow = s => TRIM.ORDER.filter(k => Number(trim[s][k]) > 0).map(k => TRIM.ITEMS[k].name + (trim[s][k] > 1 ? '×' + trim[s][k] : '')).join('、') || '無';
    return `
      <div class="panel-box">
        <div class="trim-always">
          <div class="trim-always-row" style="justify-content:space-between;"><b>內建閥件</b><b class="mono txt-warn">${(L ? L.trimKpa : 0).toFixed(1)} kPa</b></div>
          <div class="trim-always-row"><i>進</i><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${summaryRow('in')}</span></div>
          <div class="trim-always-row"><i>出</i><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${summaryRow('out')}</span></div>
          <select class="sel-xs" data-act="trim-preset" aria-label="套用閥件組合">
            <option value="">套用閥件組合…</option>
            ${Object.entries(TRIM.PRESETS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}
          </select>
        </div>
        <details class="fold" id="trimFold" ${state.trimOpen ? 'open' : ''} style="border-top:1px solid var(--line);">
          <summary class="panel-box-h" style="background:#fff;"><span>細項自訂與個別壓降</span><span class="hint">展開調整</span></summary>
          <div class="panel-box-b">
            <div class="trim-grid">${sideHtml('in', '進水側')}${sideHtml('out', '出水側')}</div>
            <div class="trim-foot">
              閥件合計 <b class="mono">${(L ? L.trimKpa : 0).toFixed(1)} kPa</b>
              ${inPr ? `· 接管 DN${inPr.dn} · ${inPr.v.toFixed(2)} m/s` : '· 尚未接管 (K 值件以 0 流速計)'}
            </div>
          </div>
        </details>
      </div>`;
  }

  function designFieldsHtml(n, def, comp) {
    const isPump = def.cat === 'cat_pump';
    const si = comp.sourceInfo[n.id];
    const units = D.canGroup(def) && def.role !== 'terminal' ? (n.isStandby
      ? `<div class="alert warn" style="margin:0;"><b>目前為單台備用機</b>（不計入運轉流量與耗電；取消下方備用勾選即可恢復運轉）。</div>`
      : `<div class="f-row2">
          ${numField('qty', '運轉台數', D.dutyUnits(n), '台', 1, { min: 1, int: true })}
          ${numField('standby', '備用台數', D.standbyUnits(n), '台', 1, { min: 0, int: true })}
        </div>`) : '';

    let design = '';
    if (def.role === 'source') {
      const capChips = [200, 300, 450, 600, 800, 1000].map(rt => `<button type="button" class="chip ${Number(n.capRt) === rt ? 'on' : ''}" data-act="set-cap" data-v="${rt}">${rt}RT</button>`).join('');
      const regimeChips = def.cop && n.type !== 'DRY_COOLER' ? `<div class="chips" style="margin-top:0;">
        ${[['7/12°C 標準', 7, 5], ['7/13°C 大ΔT', 7, 6], ['13/18°C 中溫', 13, 5], ['12/18°C 高溫', 12, 6]].map(([lbl, s, d]) => `<button type="button" class="chip" data-act="set-regime" data-sup="${s}" data-dt="${d}">${lbl}</button>`).join('')}
      </div>` : '';
      design = `<div class="f-sec-title">機組選型與備援</div>${units}
        ${numField('capRt', '單台額定容量', n.capRt || '', 'RT', 25, { allowEmpty: true, placeholder: '不指定', hint: si && si.sugRt ? `<button type="button" class="link-btn" data-act="set-cap" data-v="${si.sugRt}">建議 ${si.sugRt}</button>` : '' })}
        <div class="chips" style="margin-top:0;">${capChips}</div>
        <div class="f-sec-title">冰水側條件</div>
        ${regimeChips}
        <div class="f-row2">
          ${numField('supT', '供水溫度', n.supT ?? def.supT ?? 7, '°C', 0.5, { min: -20, max: 30 })}
          ${numField('dt', '設計 ΔT', n.dt ?? def.defaultDt, '°C', 0.5, { min: 0.5 })}
        </div>
        <div class="f-row2">
          ${def.cop ? numField('cop', '設計 COP', n.cop ?? def.cop, '', 0.1, { min: 1, max: 40 }) : '<div></div>'}
          ${numField('equipDpKpa', '蒸發器 ΔP', n.equipDpKpa ?? def.defaultEquipDp, 'kPa', 5)}
        </div>
        ${def.waterCooled ? `<div class="f-sec-title">冷卻水側條件</div><div class="f-row2">${numField('cwDt', '冷卻水 ΔT', n.cwDt ?? 5, '°C', 0.5, { min: 1 })}${numField('condDpKpa', '冷凝器 ΔP', n.condDpKpa ?? 60, 'kPa', 5)}</div>` : ''}`;
    } else if (isPump) {
      const showNpsh = n.type === 'CW_PUMP' || comp.pumpDuty[n.id]?.npshaM != null;
      design = `<div class="f-sec-title">泵組與效率</div>${units}
        <div class="f-row2">
          ${numField('eta', '泵效率', Math.round((Number(n.eta) || def.eta || 0.75) * 100), '%', 1, { min: 30, max: 92 })}
          ${numField('headM', '手動揚程', n.headM || '', 'm', 1, { allowEmpty: true, placeholder: '自動' })}
        </div>
        <div class="chips" style="margin-top:0;">${[70, 75, 80, 85].map(e => `<button type="button" class="chip ${Math.round((Number(n.eta) || def.eta || 0.75) * 100) === e ? 'on' : ''}" data-act="set-eta" data-v="${e}">${e}%</button>`).join('')}</div>
        ${showNpsh ? `<div class="f-sec-title">NPSH 吸入條件</div><div class="f-row2">${numField('suctionHeadM', '吸入靜水頭', n.suctionHeadM ?? D.EQUIP_DEFS.CW_PUMP.suctionHeadM ?? 1.5, 'm', 0.5, { min: -10, max: 20 })}${numField('npshrM', '泵 NPSHr', n.npshrM ?? D.EQUIP_DEFS.CW_PUMP.npshrM ?? 3.5, 'm', 0.5, { min: 0.5, max: 15 })}</div>` : ''}`;
    } else if (def.role === 'hx') {
      design = `${units}
        <div class="f-row2">
          ${numField('dt', '一次側 ΔT', n.dt ?? def.defaultDt, '°C', 0.5, { min: 0.5 })}
          ${numField('approach', '趨近溫差', n.approach ?? def.approach ?? 1.5, '°C', 0.5)}
        </div>
        <div class="f-row2">
          ${numField('equipDpKpa', '一次側 ΔP', n.equipDpKpa ?? def.defaultEquipDp, 'kPa', 5)}
          ${numField('secDpKpa', '二次側 ΔP', n.secDpKpa ?? def.secDp ?? 25, 'kPa', 5)}
        </div>`;
    } else if (def.role === 'terminal') {
      const isRt = state.capUnit === 'RT';
      const capVal = isRt ? Number(((Number(n.kw ?? def.defaultKw) || 0) / 3.51685).toFixed(1)) : (n.kw ?? def.defaultKw);
      const capField = isRt
        ? numField('capRtTerm', '單台能力', capVal, 'RT', 2, { unitToggle: true, hint: `${fx0(n.kw)} kW` })
        : numField('kw', '單台能力', capVal, 'kW', 10, { unitToggle: true, hint: `${((Number(n.kw) || 0) / 3.51685).toFixed(1)} RT` });
      const kwPresets = { FCU: [7, 10, 12, 16], DCC: [35, 45, 60], AHU: [80, 120, 160, 220], MAU: [200, 350, 550, 800], CRAH: [150, 200, 250], LIQUID_RACK: [80, 100, 130] }[n.type] || [50, 100, 150, 250];
      design = `
        <div class="f-row2">
          ${numField('qty', '台數', n.qty || 1, '台', 1, { min: 1, int: true })}
          ${capField}
        </div>
        <div class="chips" style="margin-top:0;">${kwPresets.map(w => `<button type="button" class="chip ${Number(n.kw) === w ? 'on' : ''}" data-act="set-kw" data-v="${w}">${isRt ? (w / 3.51685).toFixed(0) + 'RT' : w + 'kW'}</button>`).join('')}</div>
        <div class="f-row2">
          ${numField('dt', '設計 ΔT', n.dt ?? def.defaultDt, '°C', 0.5, { min: 0.5 })}
          ${numField('equipDpKpa', '盤管 ΔP', n.equipDpKpa ?? def.defaultEquipDp, 'kPa', 5)}
        </div>
        <div class="chips" style="margin-top:0;">${[5, 6, 7, 8].map(d => `<button type="button" class="chip ${Number(n.dt ?? def.defaultDt) === d ? 'on' : ''}" data-act="set-dt" data-v="${d}">ΔT ${d}°C</button>`).join('')}</div>`;
    } else if (n.type === 'BUFFER_TANK') {
      design = `
        <div class="f-row2">
          ${numField('volM3', '有效容積', n.volM3 || '', 'm³', 1, { allowEmpty: true, placeholder: `自動 ${def.holdMin}min` })}
          ${numField('equipDpKpa', '本體 ΔP', n.equipDpKpa ?? def.defaultEquipDp, 'kPa', 2)}
        </div>`;
    } else if (n.type === 'COOLING_TOWER') {
      const ti = comp.towerInfo[n.id] || {};
      design = `${units}<div class="f-row2">${numField('cwSupT', '出水溫度', n.cwSupT ?? def.cwSupT, '°C', 0.5, { min: 5, max: 45 })}${ti.sourceIds?.length && ti.range != null ? numField('cwRange', '冷卻水溫差', Number(ti.range.toFixed(1)), '°C', 0.5, { min: 1, max: 15 }) : '<div></div>'}</div>
        <div class="f-row2">${numField('staticLiftM', '靜揚程', n.staticLiftM ?? def.staticLiftM, 'm', 0.5, { max: 30 })}${numField('equipDpKpa', '噴頭 ΔP', n.equipDpKpa ?? def.defaultEquipDp, 'kPa', 5)}</div>
        <div class="hint">靜揚程是集水盤水面到噴頭的高差。改溫差時，會一併修改這座水塔所連主機的冷卻水 ΔT。</div>`;
    } else if (n.type === 'EXP_TANK') {
      design = `<div class="f-row2">${numField('fillKpa', '初充壓力 (錶壓)', n.fillKpa ?? def.fillKpa, 'kPa', 10)}${numField('maxKpa', '最高壓力 (錶壓)', n.maxKpa ?? def.maxKpa, 'kPa', 10)}</div>
        <div class="f-row2">${numField('maxT', '停機最高水溫', n.maxT ?? def.maxT, '°C', 1, { max: 60 })}<div></div></div>`;
    } else {
      const outs = D.OUTS[n.type];
      design = `<div class="f-row2">${numField('equipDpKpa', '本體內阻 ΔP', n.equipDpKpa ?? def.defaultEquipDp, 'kPa', 5)}
        ${outs ? numField('outs', '分歧出口數', D.outCount(n), '孔', 1, { min: 1, max: D.MAX_OUTS, int: true, hint: '接管時自動增加' }) : '<div></div>'}</div>`;
    }
    return design;
  }

  // ---- 多選：同型一次改整批 ----
  function renderBatchInspector(comp, body) {
    const groups = {};
    state.selectedNodeIds.forEach(id => { const n = nodeById(id); if (n) (groups[n.type] = groups[n.type] || []).push(n); });
    $('inspectorHeader').textContent = `批次編輯 · ${state.selectedNodeIds.size} 台`;
    const selList = [...state.selectedNodeIds].map(nodeById).filter(Boolean);
    const totKw = selList.reduce((s, x) => s + (comp.ownKw[x.id] || 0), 0);
    const totLpm = selList.reduce((s, x) => s + (comp.nodeTotalOutLpm[x.id] || 0), 0);
    const hasTerms = selList.some(x => D.EQUIP_DEFS[x.type]?.role === 'terminal');
    body.innerHTML = (totKw > 0 || totLpm > 0 ? `<div class="kpi-2x2" style="margin-bottom:8px;">
      <div class="kpi-mini accent"><div class="k">選取末端總負荷</div><div class="v">${fx0(totKw)} <small style="font-size:11px;">kW</small></div><div class="s">${(totKw / 3.51685).toFixed(0)} RT</div></div>
      <div class="kpi-mini"><div class="k">選取總流量</div><div class="v">${fx0(totLpm)} <small style="font-size:11px;">LPM</small></div><div class="s">${hasTerms ? `<button type="button" class="link-btn" onclick="HF.setBatchValve('picv')">全改 PICV</button> · <button type="button" class="link-btn" onclick="HF.setBatchValve('cv2')">全改 2WV</button>` : `${selList.length} 台設備`}</div></div>
    </div>` : '') + Object.entries(groups).map(([type, list]) => {
      const def = D.EQUIP_DEFS[type] || D.EQUIP_DEFS.AHU;
      return `<div class="panel-box" data-batch="${type}"><div class="panel-box-h"><span>${escHtml(def.name)} × ${list.length}</span>
        <select class="sel-xs" data-act="trim-preset" data-type="${type}" aria-label="套用閥件組合"><option value="">閥件組合…</option>${Object.entries(TRIM.PRESETS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select></div>
        <div class="panel-box-b f-stack">${designFieldsHtml(list[0], def, comp)}</div>
        <div class="batch-tags">${list.map(n => `<button type="button" class="chip" onclick="HF.selectNode('${n.id}')">${escHtml(n.tag)}</button>`).join('')}</div></div>`;
    }).join('') + `<div class="panel-box"><div class="panel-box-h"><span>批次設定區域分組 (Zone)</span></div><div class="panel-box-b"><input type="text" id="inpBatchZone" list="zoneDatalist" class="sel-sm" placeholder="輸入後將套用到全部 ${state.selectedNodeIds.size} 台選取設備"></div></div>` + '<div class="hint" style="padding:0 2px;">改一格即套用到該型全部選取設備；數值不一致的欄位顯示「多個值」。</div>';
    const bz = $('inpBatchZone');
    if (bz) {
      const zs = new Set([...state.selectedNodeIds].map(id => String(nodeById(id)?.zone || '')));
      if (zs.size === 1) bz.value = [...zs][0];
      bz.addEventListener('focus', () => pushHistory());
      bz.addEventListener('change', e => {
        const z = e.target.value.trim();
        state.selectedNodeIds.forEach(id => { const n = nodeById(id); if (n) { if (z) n.zone = z; else delete n.zone; } });
        renderZones(); persistState(); showToast(`已更新 ${state.selectedNodeIds.size} 台設備的區域分組`);
      });
    }
    // 值不一致 → 清空並提示
    Object.entries(groups).forEach(([type, list]) => {
      body.querySelectorAll(`[data-batch="${type}"] [data-f], [data-batch="${type}"] [data-act="set-cap"]`).forEach(el => { el.dataset.type = type; });
      body.querySelectorAll(`[data-batch="${type}"] input[data-f]`).forEach(el => {
        const f = el.dataset.f;
        if (new Set(list.map(n => curField(n, f))).size > 1) { el.value = ''; el.placeholder = '多個值'; }
      });
    });
  }

  function renderNodeInspector(n, comp, body) {
    const def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;
    $('inspectorHeader').textContent = `設備屬性 · ${n.tag || def.name}`;
    const design = designFieldsHtml(n, def, comp);
    const same = state.nodes.filter(x => x.type === n.type).length - 1;
    const canStandby = D.hasStandby(def) && D.dutyUnits(n) + D.standbyUnits(n) === 1;

    const portRows = D.getPorts(n).map(pt => {
      const conn = state.pipes.filter(p => (p.fromId === n.id && p.fromPortId === pt.id) || (p.toId === n.id && p.toPortId === pt.id));
      const loopMeta = D.LOOP_SYSTEMS[pt.loop] || D.LOOP_SYSTEMS.CHWS;
      return `<tr>
          <td style="font-weight:700;">${escHtml(pt.name)}</td>
          <td class="mono"><span style="color:${loopMeta.ink};font-weight:700;">${pt.loop}</span> · ${pt.flowDir === 'out' ? '出' : (pt.flowDir === 'in' ? '進' : '雙向')}</td>
          <td class="r">${conn.length ? `<span class="check-pill pass">已接 ${conn.length}</span>` : `<span class="check-pill warn">空</span>`}</td>
        </tr>`;
    }).join('');

    body.innerHTML = `
      <div class="eq-head">
        <svg viewBox="${SYM.VIEWBOX}" class="eq-head-sym">${SYM.getSymbolSvg(n.type)}</svg>
        <div class="eq-head-txt">
          <input type="text" id="inpNodeTag" class="tag-input" value="${escHtml(n.tag || '')}" placeholder="設備編號">
          <div class="eq-head-sub">${escHtml(def.name)} · <span class="mono">${def.abbr}</span></div>
        </div>
      </div>
      <div id="inspResults">${nodeResultsHtml(n, def, comp)}</div>
      <div class="panel-box">
        <div class="panel-box-h"><span>設計參數</span><span class="hint">修改即時重算</span></div>
        <div class="panel-box-b f-stack">${design}
          <div class="field"><label>所屬區域分組 (Zone)</label><input type="text" id="inpNodeZone" list="zoneDatalist" class="sel-sm" value="${escHtml(n.zone || '')}" placeholder="例：B2F 冰水主機房（選填）"></div>
          ${canStandby ? `<label class="ck"><input type="checkbox" data-act="standby" ${n.isStandby ? 'checked' : ''}> 這台是備用機（不分攤流量，管徑仍依投入時選）</label>` : ''}
          ${same > 0 ? `<div class="f-row2"><button type="button" class="btn" data-act="apply-trim-same">僅套閥件 (${same} 台)</button><button type="button" class="btn" data-act="apply-same">套全部規格 (${same} 台)</button></div>` : ''}</div>
      </div>
      ${trimEditorHtml(n, def, comp)}
      <details class="panel-box fold">
        <summary class="panel-box-h"><span>接口 Ports</span><span class="mono">${D.getPorts(n).length} 孔</span></summary>
        <div class="tbl-x"><table class="mini-tbl"><tbody>${portRows}</tbody></table></div>
      </details>
      <details class="panel-box fold">
        <summary class="panel-box-h"><span>設備說明</span><span></span></summary>
        <div class="rationale-box" style="border:none;border-radius:0;">
          <div>${escHtml(def.purpose)}</div>
          <div style="margin-top:4px;"><b>建議上游：</b>${escHtml(def.upstreamHint)}</div>
          <div><b>建議下游：</b>${escHtml(def.downstreamHint)}</div>
        </div>
      </details>
      <div class="f-row2">
        <button type="button" class="btn" onclick="HF.duplicateSelected()">複製設備 <kbd>Ctrl+D</kbd></button>
        <button type="button" class="btn danger" onclick="HF.deleteSelected()">刪除設備 <kbd>Del</kbd></button>
      </div>
    `;
    $('inpNodeTag').addEventListener('input', e => {
      n.tag = e.target.value;
      $('inspectorHeader').textContent = `設備屬性 · ${n.tag || def.name}`;
      recomputeAndRender(true);
    });
    const zEl = $('inpNodeZone');
    if (zEl) {
      zEl.addEventListener('focus', () => pushHistory());
      zEl.addEventListener('input', e => { n.zone = e.target.value.trim(); renderZones(); persistState(); });
    }
  }

  function selectedSingleNode() {
    if (state.selectedNodeIds.size !== 1) return null;
    return state.nodes.find(x => x.id === Array.from(state.selectedNodeIds)[0]) || null;
  }

  function refreshInspResults() {
    const n = selectedSingleNode();
    const box = $('inspResults');
    if (!n || !box) return;
    const def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;
    box.innerHTML = nodeResultsHtml(n, def, state.computed);
  }

  function parseFieldVal(el) {
    const raw = el.value.trim();
    if (raw === '' && el.dataset.empty) return null;
    let v = el.dataset.kind === 'int' ? parseInt(raw, 10) : parseFloat(raw);
    if (!Number.isFinite(v)) return undefined;
    const min = Number(el.dataset.min);
    if (Number.isFinite(min)) v = Math.max(min, v);
    if (el.dataset.max) v = Math.min(Number(el.dataset.max), v);
    return v;
  }
  function storeField(n, field, v) {
    if (field === 'eta') n.eta = v == null ? null : v / 100;
    else if (field === 'capRtTerm') n.kw = v == null ? 0 : Number((v * 3.51685).toFixed(1));
    // 水塔溫差由主機冷卻水 ΔT 決定：在水塔改，等於改接在它上面的主機
    else if (field === 'cwRange') state.computed.towerInfo[n.id].sourceIds.forEach(id => { nodeById(id).cwDt = v; });
    else n[field] = v;
    OPS.fixStandby(n);
  }

  // 欄位作用對象：單選=該台；批次面板=該型所有選取設備
  function fieldTargets(el) {
    const type = el.dataset.type;
    if (type) return [...state.selectedNodeIds].map(nodeById).filter(n => n && n.type === type);
    const n = selectedSingleNode();
    return n ? [n] : [];
  }
  const curField = (n, f) => {
    const def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;
    if (f === 'eta') return Math.round((Number(n.eta) || def.eta || 0.75) * 100);
    if (f === 'capRtTerm') return Number(((Number(n.kw ?? def.defaultKw) || 0) / 3.51685).toFixed(1));
    if (f === 'outs') return D.outCount(n);
    if (f === 'cwRange') return Number((state.computed.towerInfo[n.id]?.range || 0).toFixed(1));
    const dflt = {
      supT: def.supT, dt: def.defaultDt, cop: def.cop, equipDpKpa: def.defaultEquipDp,
      secDpKpa: def.secDp, approach: def.approach, cwDt: 5, condDpKpa: 60,
      cwSupT: def.cwSupT, staticLiftM: def.staticLiftM,
      suctionHeadM: def.suctionHeadM ?? D.EQUIP_DEFS.CW_PUMP.suctionHeadM ?? 1.5,
      npshrM: def.npshrM ?? D.EQUIP_DEFS.CW_PUMP.npshrM ?? 3.5,
      fillKpa: def.fillKpa, maxKpa: def.maxKpa, maxT: def.maxT,
      kw: def.defaultKw, qty: 1, standby: 0
    };
    const v = Number(n[f] ?? dflt[f]);
    return Number.isFinite(v) ? v : 0;
  };

  function setupInspectorDelegation() {
    const body = $('inspectorBody');
    body.addEventListener('focusin', e => {
      if (e.target.matches('input[data-f], input[data-trimdp], #inpPipeLen, #inpPipeFit, #inpNodeTag')) pushHistory();
    });
    body.addEventListener('input', e => {
      const el = e.target;
      if (el.matches('input[data-f]')) {
        const v = parseFieldVal(el);
        if (v === undefined) return;
        const ts = fieldTargets(el);
        if (!ts.length) return;
        ts.forEach(n => { storeField(n, el.dataset.f, v); if (el.dataset.f === 'outs') OPS.tidyPorts(state, n.id); });
        recomputeAndRender(true);
        refreshInspResults();
      } else if (el.matches('input[data-trimdp]')) {
        const n = selectedSingleNode(), v = parseFloat(el.value);
        if (!n || !Number.isFinite(v)) return;
        n.trimDp = { ...(n.trimDp || {}), [el.dataset.trimdp]: Math.max(0, v) };
        recomputeAndRender(true);
        refreshInspResults();
      }
    });
    body.addEventListener('toggle', e => { if (e.target.id === 'trimFold') state.trimOpen = e.target.open; }, true);
    body.addEventListener('change', e => {
      const el = e.target;
      if (el.matches('select[data-act="trim-preset"]')) {
        const key = el.value, ts = fieldTargets(el);
        if (!key || !ts.length) return;
        pushHistory();
        const pr = TRIM.PRESETS[key];
        ts.forEach(n => { n.trim = { in: { ...pr.in }, out: { ...pr.out } }; delete n.valvePkg; });
        recomputeAndRender();
        showToast(`已套用閥件組合：${pr.label}${ts.length > 1 ? ` (${ts.length} 台)` : ''}`);
        return;
      }
      if (el.matches('[data-act="standby"]')) {
        const n = selectedSingleNode(); if (!n) return;
        pushHistory();
        if (el.checked) n.isStandby = true; else delete n.isStandby;
        recomputeAndRender();
        return;
      }
      if (el.matches('input[data-f]') && el.value !== '') {
        const raw = parseFloat(el.value), v = parseFieldVal(el);
        if (Number.isFinite(raw) && raw !== v) showToast(`${el.getAttribute('aria-label')}可輸入 ${el.dataset.min}–${el.dataset.max || '∞'}，已改為 ${v}`);
      }
      // 等焦點移到下一欄、滑鼠放開後再重畫
      if (el.matches('input[data-f], input[data-trimdp], #inpPipeLen, #inpPipeFit')) whenReleased(renderInspector);
    });
    body.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur(); });
    body.addEventListener('click', e => {
      const btn = e.target.closest('[data-act]');
      if (!btn || btn.tagName === 'SELECT' || btn.tagName === 'INPUT') return;
      const act = btn.dataset.act;
      const ts = fieldTargets(btn);
      if (!ts.length) return;
      const n = ts[0];
      const def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;
      if (act === 'step') {
        pushHistory();
        const f = btn.dataset.f;
        ts.forEach(t => {
          const hi = btn.dataset.max ? Number(btn.dataset.max) : Infinity;
          storeField(t, f, Math.min(hi, Math.max(Number(btn.dataset.min) || 0, Number((curField(t, f) + Number(btn.dataset.d)).toFixed(2)))));
          if (f === 'outs') OPS.tidyPorts(state, t.id);
        });
        recomputeAndRender();
        return;
      }
      if (act === 'auto') {
        e.preventDefault();
        pushHistory();
        ts.forEach(t => { delete t[btn.dataset.f]; });
        recomputeAndRender();
        return;
      }
      if (act === 'set-cap') {
        e.preventDefault(); pushHistory();
        ts.forEach(t => { t.capRt = Number(btn.dataset.v); });
        recomputeAndRender(); return;
      }
      if (act === 'set-kw') {
        e.preventDefault(); pushHistory();
        ts.forEach(t => { t.kw = Number(btn.dataset.v); });
        recomputeAndRender(); return;
      }
      if (act === 'set-dt') {
        e.preventDefault(); pushHistory();
        ts.forEach(t => { t.dt = Number(btn.dataset.v); });
        recomputeAndRender(); return;
      }
      if (act === 'set-eta') {
        e.preventDefault(); pushHistory();
        ts.forEach(t => { t.eta = Number(btn.dataset.v) / 100; });
        recomputeAndRender(); return;
      }
      if (act === 'set-regime') {
        e.preventDefault(); pushHistory();
        ts.forEach(t => { t.supT = Number(btn.dataset.sup); t.dt = Number(btn.dataset.dt); });
        recomputeAndRender(); return;
      }
      if (act === 'apply-trim-same') {
        const others = state.nodes.filter(x => x.type === n.type && x.id !== n.id);
        pushHistory();
        const copy = v => JSON.parse(JSON.stringify(v));
        others.forEach(o => {
          o.trim = copy(TRIM.getTrim(n, def));
          if (n.trimDp == null) delete o.trimDp; else o.trimDp = copy(n.trimDp);
          delete o.valvePkg;
        });
        recomputeAndRender();
        showToast(`已僅套用閥件組到 ${others.length} 台${def.name}`);
        return;
      }
      if (act === 'apply-same') {
        const others = state.nodes.filter(x => x.type === n.type && x.id !== n.id);
        pushHistory();
        const copy = v => JSON.parse(JSON.stringify(v));
        others.forEach(o => {
          D.SPEC_KEYS.forEach(k => { if (n[k] == null) delete o[k]; else o[k] = copy(n[k]); });
          o.trim = copy(TRIM.getTrim(n, def));
          delete o.valvePkg;
        });
        recomputeAndRender();
        showToast(`已套全部規格與閥件到 ${others.length} 台${def.name}`);
        return;
      }
      if (act === 'trim-toggle' || act === 'trim-step') {
        pushHistory();
        const trim = TRIM.getTrim(n, def);
        n.trim = { in: { ...trim.in }, out: { ...trim.out } };
        delete n.valvePkg;
        const s = btn.dataset.side, key = btn.dataset.key;
        const cur = Number(n.trim[s][key]) || 0;
        const next = act === 'trim-toggle' ? (cur > 0 ? 0 : 1) : Math.min(9, Math.max(0, cur + Number(btn.dataset.d)));
        if (next > 0) n.trim[s][key] = next; else delete n.trim[s][key];
        recomputeAndRender();
      }
    });
  }

  function pipeResultsHtml(p, pr) {
    return `<div class="kpi-2x2">
        <div class="kpi-mini accent">
          <div class="k">管徑與流速 (上限 ${pr.maxV} m/s)</div>
          <div class="v">DN${pr.dn} <small style="font-size:11.5px;">· ${pr.v.toFixed(2)} m/s</small></div>
          <div class="s">${pr.vs.label} · ${Math.round(pr.flowLpm)} LPM${state.diversity < 1 && pr.loopType !== 'CW' ? (pr.divFactor < 1 ? `（主幹，含使用率 ${Math.round(pr.divFactor * 100)}%）` : '（支管，滿載 100%）') : ''}</div>
        </div>
        <div class="kpi-mini warn">
          <div class="k">${pr.isReturn ? `回水管壓降${state.loopFactor === 2 ? ' (已含於供水 ×2)' : ''}` : `迴路壓降 (${state.loopFactor === 2 ? '供回×2' : '單程'})`}</div>
          <div class="v">${pr.loopDpKpa.toFixed(2)} <small style="font-size:11px;">kPa</small></div>
          <div class="s">比摩阻 ${pr.dpPerM.toFixed(1)} Pa/m</div>
        </div>
      </div>`;
  }
  function refreshPipeInspResults() {
    const p = state.pipes.find(x => x.id === state.selectedPipeId), box = $('pipeResults');
    if (p && box) box.innerHTML = pipeResultsHtml(p, state.computed.pipeResults[p.id]);
  }

  function renderPipeInspector(p, comp, body) {
    const pr = comp.pipeResults[p.id];
    const upN = comp.nodeMap[pr.upId], dnN = comp.nodeMap[pr.dnId];
    const loopMeta = D.LOOP_SYSTEMS[pr.loopType] || D.LOOP_SYSTEMS.CHWS;
    $('inspectorHeader').textContent = `管段屬性 · ${upN?.tag || ''} → ${dnN?.tag || ''}`;

    body.innerHTML = `
      <div id="pipeResults">${pipeResultsHtml(p, pr)}</div>

      <div class="f-stack">
        <div class="cp-step" style="background:#F8FAFC;padding:6px 8px;border-radius:7px;border:1px solid var(--line);">
          <span>流體系統迴路</span>
          <b style="color:${loopMeta.ink};">${loopMeta.name}</b>
        </div>
        <div class="field">
          <label>單程管長 Length (m)</label>
          <div class="iw">
            <input type="number" class="mono" id="inpPipeLen" min="0" step="2" value="${p.lengthM ?? 15}">
            <div class="stepper">
              <button type="button" onclick="HF.stepPipeField('${p.id}','lengthM',2,0)" tabindex="-1">▲</button>
              <button type="button" onclick="HF.stepPipeField('${p.id}','lengthM',-2,0)" tabindex="-1">▼</button>
            </div>
            <span class="u">m</span>
          </div>
          <div class="chips">
            ${[5, 10, 15, 25, 40, 60].map(v => `<button type="button" class="chip ${Number(p.lengthM)===v?'on':''}" onclick="HF.setPipeVal('${p.id}','lengthM',${v})">${v}m</button>`).join('')}
          </div>
        </div>
        <div class="f-row2">
          <div class="field">
            <label>彎頭/三通餘裕 %</label>
            <div class="iw"><input type="number" class="mono" id="inpPipeFit" min="0" step="5" value="${p.fittingPct ?? 25}"><span class="u">%</span></div>
          </div>
          <div class="field">
            <label>管材（粗糙度與內徑）</label>
            <select id="inpPipeMat" class="sel-sm">
              ${Object.entries(D.MATERIALS).map(([k, v]) => `<option value="${k}" ${(p.material||'steel')===k?'selected':''}>${v.label.split(' ')[0]}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="field">
          <label>管徑選用模式 (自動 / 手動指定)</label>
          <select id="inpPipeDn" class="sel-sm">
            <option value="">自動選徑 (推薦 DN${pr.autoDn})</option>
            ${(D.MATERIALS[p.material] || D.MATERIALS.steel).sizes.map(s => `<option value="${s.dn}" ${Number(p.manualDn)===s.dn?'selected':''}>強制指定 DN${s.dn} (ID ${s.idMm} mm)</option>`).join('')}
          </select>
        </div>
        <div class="panel-box">
          <div class="panel-box-h"><span>水力明細 (Darcy-Colebrook)</span><span class="mono">Re = ${pr.Re.toExponential(2)}</span></div>
          <div class="panel-box-b">
            <div class="cp-step"><span>出口端口 → 入口端口</span><b class="mono">${escHtml(pr.upPort.id)} → ${escHtml(pr.dnPort.id)}</b></div>
            <div class="cp-step"><span>摩擦係數 f / 管內水量</span><b class="mono">${pr.f.toFixed(4)} · ${(pr.volM3 * 1000).toFixed(0)} L</b></div>
          </div>
        </div>
        <button type="button" class="btn danger" onclick="HF.deleteSelected()">刪除此管段</button>
      </div>
    `;

    const live = f => e => { p[f] = Math.max(0, parseFloat(e.target.value) || 0); recomputeAndRender(true); refreshPipeInspResults(); };
    $('inpPipeLen').addEventListener('input', live('lengthM'));
    $('inpPipeFit').addEventListener('input', live('fittingPct'));
    $('inpPipeMat').addEventListener('change', e => { pushHistory(); updatePipeField(p.id, 'material', e.target.value); });
    $('inpPipeDn').addEventListener('change', e => { pushHistory(); updatePipeField(p.id, 'manualDn', e.target.value ? Number(e.target.value) : null); });
  }

  function schedPipeRowsHtml(comp) {
    const allPipes = Object.values(comp.pipeResults);
    const sf = state.schedFilter, sq = state.schedQuery.trim().toLowerCase();
    const list = allPipes.filter(pr => {
      if (sf === 'crit' && !comp.criticalPipeIds.has(pr.id)) return false;
      if (sf === 'warn' && !pr.warning && !pr.dpHigh) return false;
      if (sf === 'CHW' && pr.loopType !== 'CHWS' && pr.loopType !== 'CHWR') return false;
      if (sf === 'CW' && pr.loopType !== 'CW') return false;
      if (sf === 'SEC' && pr.loopType !== 'PCW' && pr.loopType !== 'TCW') return false;
      if (sq) {
        const u = (comp.nodeMap[pr.upId]?.tag || '').toLowerCase(), d = (comp.nodeMap[pr.dnId]?.tag || '').toLowerCase();
        if (!`${u} ${d} ${pr.loopType} dn${pr.dn}`.includes(sq)) return false;
      }
      return true;
    });
    const rows = list.map(pr => {
      const u = comp.nodeMap[pr.upId]?.tag || '', d = comp.nodeMap[pr.dnId]?.tag || '';
      const lc = (D.LOOP_SYSTEMS[pr.loopType] || D.LOOP_SYSTEMS.CHWS).color;
      return `<tr class="clickable ${state.selectedPipeId===pr.id?'selected':''}" onclick="HF.selectPipe('${pr.id}')">
        <td style="max-width:130px;overflow:hidden;text-overflow:ellipsis;" title="${pr.loopType} ${escHtml(u)}→${escHtml(d)}"><i class="loop-dot" style="background:${lc}"></i>${escHtml(u)}→${escHtml(d)}</td>
        <td class="mono" style="font-weight:700;">DN${pr.dn}</td>
        <td class="r mono">${Math.round(pr.flowLpm)}</td>
        <td class="r mono ${pr.warning ? 'bad' : ''}">${pr.v.toFixed(2)}</td>
        <td class="r mono" style="font-weight:700;">${pr.loopDpKpa.toFixed(1)}</td>
      </tr>`;
    }).join('') || `<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:12px;">沒有符合條件的管段</td></tr>`;
    return { rows, count: list.length, total: allPipes.length };
  }

  function renderScheduleTab(comp, body) {
    $('inspectorHeader').textContent = `管網明細與驗收測試 (${state.pipes.length} 段)`;
    const allPipes = Object.values(comp.pipeResults);
    const sf = state.schedFilter;
    const prData = schedPipeRowsHtml(comp);
    const dnAgg = {};
    allPipes.forEach(p => {
      if (!dnAgg[p.dn]) dnAgg[p.dn] = { dn: p.dn, count: 0, len: 0, volL: 0 };
      dnAgg[p.dn].count += 1; dnAgg[p.dn].len += (Number(p.lengthM) || 0) * p.qtyFactor; dnAgg[p.dn].volL += p.volM3 * 1000;
    });
    const boq = Object.values(dnAgg).sort((a, b) => a.dn - b.dn);
    const balRows = Object.values(comp.branchBalance || {}).sort((a, b) => a.loopLabel.localeCompare(b.loopLabel, 'zh-Hant') || b.excessKpa - a.excessKpa);

    const testsHtml = state.testResults ? state.testResults.map(tc => `
      <div class="test-card ${tc.pass ? 'pass' : 'fail'}">
        <div style="display:flex;justify-content:space-between;align-items:center;font-weight:700;font-size:11.5px;">
          <span>${escHtml(tc.name)}</span>
          <span class="check-pill ${tc.pass ? 'pass' : 'fail'}">${tc.pass ? 'PASS' : 'FAIL'}</span>
        </div>
        <div style="font-size:10.5px;color:var(--muted);">預期：${escHtml(tc.expected)}</div>
        <div class="mono" style="font-size:10.5px;color:var(--ink);">實測：${escHtml(tc.actual)}</div>
      </div>`).join('') : `<div style="font-size:11.5px;color:var(--muted);">按「執行測試」驗證計算核心：熱平衡、並聯分流、獨立壓源平衡、控制閥權度、物性、膨脹水箱、板換與 NPSHa 等 22 項。</div>`;

    const chip = (k, lbl) => `<button type="button" class="sched-chip ${sf === k ? 'on' : ''}" onclick="HF.setSchedFilter('${k}')">${lbl}</button>`;

    body.innerHTML = `
      <div class="panel-box">
        <div class="panel-box-h"><span>管網水力明細 (點選高亮)</span><span class="mono" id="schedPipeCnt">${prData.count}/${prData.total} 段</span></div>
        <div class="sched-filters">
          ${chip('all', '全部')}${chip('crit', '最不利')}${chip('warn', '告警')}${chip('CHW', '冰水')}${chip('CW', '冷卻水')}${chip('SEC', '二次側')}
          <input type="search" id="schedSearch" class="sched-search" value="${escHtml(state.schedQuery)}" placeholder="篩選編號或管徑 (例: CDU, DN200)">
        </div>
        <div class="tbl-x tbl-x-scroll"><table class="mini-tbl">
          <thead><tr><th>起→終</th><th>DN</th><th class="r">LPM</th><th class="r">m/s</th><th class="r">kPa</th></tr></thead>
          <tbody id="schedPipeBody">${prData.rows}</tbody>
        </table></div>
      </div>

      ${balRows.length ? `<div class="panel-box">
        <div class="panel-box-h"><span>支路水力平衡 &amp; 控制閥 Cv</span><span class="mono">${balRows.length} 末端</span></div>
        ${(comp.lowAuthCount > 0 || comp.cautionAuthCount > 0) ? `<div class="qfix-bar" style="padding:6px 8px;margin:0;border-bottom:1px solid var(--line);"><button type="button" class="qfix-btn" onclick="HF.fixAllLowAuth('picv')">低 β 全改 PICV</button><button type="button" class="qfix-btn warn" onclick="HF.fixAllLowAuth('dp')">調高 2WV ΔP 達 50%</button></div>` : ''}
        <div class="tbl-x tbl-x-scroll"><table class="mini-tbl">
          <thead><tr><th>末端</th><th class="r">多餘 kPa</th><th class="r">Cv</th><th class="r">β</th></tr></thead>
          <tbody>
            ${balRows.map(b => {
              const n = comp.nodeMap[b.nodeId] || {}, va = comp.valveAuth?.[b.nodeId];
              return `<tr class="clickable" onclick="HF.locateNode('${b.nodeId}')" title="${escHtml(b.loopLabel)}">
                <td style="max-width:110px;overflow:hidden;text-overflow:ellipsis;"><b>${escHtml(n.tag || '')}</b></td>
                <td class="r mono ${b.status === 'balance' ? 'txt-warn' : ''}">${b.status === 'index' ? '基準' : b.excessKpa.toFixed(1)}</td>
                <td class="r mono">${va ? va.cv.toFixed(1) : '—'}</td>
                <td class="r mono ${va?.lowAuth ? 'bad' : (va?.cautionAuth ? 'txt-warn' : '')}">${va ? (va.isPicv ? 'PICV' : `${Math.round(va.authority * 100)}%`) : '—'}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table></div>
      </div>` : ''}

      <div class="panel-box">
        <div class="panel-box-h"><span>材料彙整 BOQ</span><span class="mono">管內水量 ${comp.pipeWaterVolM3.toFixed(2)} m³</span></div>
        <div class="tbl-x"><table class="mini-tbl">
          <thead><tr><th>管徑</th><th class="r">段</th><th class="r">總管長</th><th class="r">水量 (L)</th></tr></thead>
          <tbody>
            ${boq.map(r => `<tr><td class="mono" style="font-weight:700;color:var(--accent);">DN${r.dn}</td><td class="r mono">${r.count}</td><td class="r mono" style="font-weight:700;">${r.len.toFixed(1)}m</td><td class="r mono">${Math.round(r.volL).toLocaleString()}</td></tr>`).join('')}
          </tbody>
        </table></div>
      </div>

      <div class="panel-box">
        <div class="panel-box-h">
          <span>工程水力驗收測試</span>
          <button type="button" class="btn primary" style="height:24px;padding:0 8px;font-size:11px;" id="btnRunTests" onclick="HF.runTestsUI()">執行測試</button>
        </div>
        <div class="panel-box-b" style="display:flex;flex-direction:column;gap:6px;" id="testResultsWrap">${testsHtml}</div>
      </div>
    `;
    const ss = $('schedSearch');
    if (ss) ss.addEventListener('input', e => {
      state.schedQuery = e.target.value;
      const d = schedPipeRowsHtml(state.computed);
      const tb = $('schedPipeBody'), cnt = $('schedPipeCnt');
      if (tb) tb.innerHTML = d.rows;
      if (cnt) cnt.textContent = `${d.count}/${d.total} 段`;
    });
  }

  function recomputeAndRender(skipInspector = false) {
    state.computed = HYD.solveNetwork(state);
    renderCanvas();
    if (!skipInspector) renderInspector();
    TBL.render();
    persistState();
  }

  // ---- Palette Build & Drag ----
  function buildPalette() {
    const body = $('paletteBody');
    const scen = SCN.SCENARIOS[state.scenario] || SCN.SCENARIOS.cleanroom;
    const recSet = new Set(scen.recommended);
    const q = state.searchQuery.trim().toLowerCase();

    if (!q) $('paletteTitle').textContent = state.paletteFilter === 'recommended'
      ? `${scen.short} 推薦設備 (${scen.recommended.length})`
      : (state.paletteFilter === 'common' ? '常用工程設備' : `完整設備圖庫 (${VISIBLE_COUNT})`);

    setOn($('filterRecBtn'), state.paletteFilter === 'recommended');
    setOn($('filterCommonBtn'), state.paletteFilter === 'common');
    setOn($('filterAllBtn'), state.paletteFilter === 'all');

    let html = !q ? `<details class="blk-strip blk-fold">
      <summary class="blk-strip-h" style="margin:0;"><span>快速子系統積木 (4 組)</span><span class="hint">展開一鍵擺放 ▾</span></summary>
      <div class="blk-grid">${Object.entries(OPS.BLOCKS).map(([k, b]) => `<button type="button" class="blk-btn" onclick="HF.insertBlock('${k}')" title="${escHtml(b.desc)}">+ ${escHtml(b.label)}<i>${escHtml(b.desc)}</i></button>`).join('')}</div>
    </details>` : '', found = 0;
    const cats = D.CATEGORIES.filter(c => !c.hidden);
    // 搜尋時跨全部分類，本案推薦排最前
    (q ? [{ id: '_rec', label: '本案推薦' }, ...cats] : cats).forEach(cat => {
      const items = Object.entries(D.EQUIP_DEFS).filter(([type, d]) => {
        if (d.hidden) return false;
        if (q) {
          if (cat.id === '_rec' ? !recSet.has(type) : (d.cat !== cat.id || recSet.has(type))) return false;
          return `${d.name} ${d.enName} ${d.abbr} ${type} ${d.purpose}`.toLowerCase().includes(q);
        }
        if (d.cat !== cat.id) return false;
        if (state.paletteFilter === 'recommended' && !recSet.has(type)) return false;
        return state.paletteFilter !== 'common' || d.common;
      });
      found += items.length;
      if (!items.length) return;
      const isCol = Boolean(state.collapsedCats[cat.id]) && !q;
      html += `
        <div class="cat-group ${isCol ? 'collapsed' : ''}" data-cat="${cat.id}">
          <button type="button" class="cat-header" aria-expanded="${!isCol}" onclick="HF.toggleCat('${cat.id}')">
            <span>${cat.label}</span>
            <span class="mono">${items.length} ${isCol ? '▸' : '▾'}</span>
          </button>
          <div class="stencil-grid">
            ${items.map(([type, d]) => `
              <div class="stencil-card" role="button" tabindex="0" aria-label="放置${escHtml(d.name)}" data-equip-type="${type}" title="${escHtml(d.purpose)}">
                <svg viewBox="${SYM.VIEWBOX}" xmlns="http://www.w3.org/2000/svg">${SYM.getSymbolSvg(type)}</svg>
                <div class="stencil-name">${escHtml(d.name)}</div>
                <div class="stencil-sub">${d.abbr} · ${d.ports.length} 接口</div>
              </div>
            `).join('')}
          </div>
        </div>`;
    });

    if (!html) {
      html = `<div style="text-align:center;color:var(--muted);padding:22px 10px;font-size:12px;">圖庫裡沒有「${escHtml(state.searchQuery)}」。試試中文名稱或縮寫，例如 CDU、板換。</div>`;
    }
    if (q) $('paletteTitle').textContent = `搜尋全部設備 (${found})`;
    body.innerHTML = html;

    body.querySelectorAll('.stencil-card').forEach(card => {
      card.addEventListener('keydown', e => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault(); e.stopPropagation();
        const r = $('canvasWrap').getBoundingClientRect();
        addEquipmentAt(card.dataset.equipType, (r.width * 0.5 - state.pan.x) / state.zoom, (r.height * 0.5 - state.pan.y) / state.zoom);
      });
      card.addEventListener('mousedown', e => {
        if (e.button !== 0) return;
        e.preventDefault();
        const type = card.dataset.equipType;
        const def = D.EQUIP_DEFS[type];
        const startX = e.clientX, startY = e.clientY;
        let dragging = false;
        const ghost = $('dragGhost');

        const onMove = ev => {
          if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 6) {
            dragging = true;
            ghost.innerHTML = `<svg width="60" height="30" viewBox="${SYM.VIEWBOX}">${SYM.getSymbolSvg(type)}</svg><span>${escHtml(def.name)}</span>`;
            ghost.hidden = false;
          }
          if (dragging) {
            const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.svg-pipe-group');
            document.querySelectorAll('.svg-pipe-group.drop').forEach(g => g.classList.remove('drop'));
            if (hit) hit.classList.add('drop');
          }
          if (dragging) { ghost.style.left = `${ev.clientX}px`; ghost.style.top = `${ev.clientY}px`; }
        };
        const onUp = ev => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          ghost.hidden = true;
          const wrapRect = $('canvasWrap').getBoundingClientRect();
          if (dragging) {
            if (ev.clientX >= wrapRect.left && ev.clientX <= wrapRect.right && ev.clientY >= wrapRect.top && ev.clientY <= wrapRect.bottom) {
              const pipeEl = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.svg-pipe-group');
              if (pipeEl) { insertOn(pipeEl.dataset.pipeId, type); return; }
              const w = clientToWorld(ev.clientX, ev.clientY);
              addEquipmentAt(type, w.x, w.y);
            }
          } else {
            addEquipmentAt(type, (wrapRect.width * 0.5 - state.pan.x) / state.zoom, (wrapRect.height * 0.5 - state.pan.y) / state.zoom);
          }
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });
    });
  }

  function addEquipmentAt(type, worldX, worldY) {
    const def = D.EQUIP_DEFS[type];
    if (!def) return;
    pushHistory();
    const node = OPS.addNode(state, type, worldX, worldY);
    selectNodes([node.id]);
    recomputeAndRender();
    showToast(`已擺放 ${node.tag} (${def.name})`);
  }

  function selectNodes(ids) {
    state.selectedNodeIds = new Set(ids);
    state.selectedPipeId = null;
    state.rightTab = ids.length ? 'prop' : 'overview';
  }

  function insertOn(pipeId, type) {
    const before = snapshot();
    const r = OPS.insertOnPipe(state, pipeId, type);
    if (!r.ok) { showToast(`無法插入：${r.reason}`); renderCanvas(); return; }
    state.history.past.push(before); state.history.future = []; updateHistoryButtons();
    selectNodes([r.node.id]);
    recomputeAndRender();
    showToast(`已將 ${r.node.tag} 串入管線，原管長平分兩段`);
  }

  // ---- 批次操作 ----
  const plural = n => (n ? `已建立 ${n} 條管線` : '沒有可新增的合法連線（可能已接好或流體不相容）');
  function runOp(fn) {
    const before = snapshot(), r = fn();
    if (snapshot() !== before) { state.history.past.push(before); state.history.future = []; updateHistoryButtons(); }
    recomputeAndRender();
    return r;
  }
  function chainSelected() { showToast(plural(runOp(() => OPS.chain(state, [...state.selectedNodeIds])))); }
  function mergeSelected() {
    const r = runOp(() => { const m = OPS.merge(state, [...state.selectedNodeIds]); if (m.gone) selectNodes(m.kept); return m; });
    showToast(r.gone ? `已合併，少了 ${r.gone} 張卡；備用台數可在右側調整` : '選取中沒有同規格設備可合併');
  }
  function splitSelected() {
    const id = [...state.selectedNodeIds][0];
    const ids = runOp(() => { const l = OPS.split(state, id); if (l.length) selectNodes(l); return l; });
    if (ids.length) showToast(`已展開成 ${ids.length} 台`);
  }
  function arrayPrompt(e) {
    const r = $('nodeQuickBar').getBoundingClientRect();
    POP.askNumber({ x: r.left, y: r.bottom + 6, title: '陣列複製', hint: '往下排列，對外連線（集管、泵組）一併接好，編號自動續編', value: 3, min: 1, max: 40, ok: '再複製 N 份', onOk: n => {
      const ids = [...state.selectedNodeIds];
      const all = runOp(() => { const l = OPS.array(state, ids, n); selectNodes([...ids, ...l]); return l; });
      reveal([...ids, ...all]);
      showToast(`已新增 ${all.length} 台設備並接好管線`);
    } });
  }
  function alignSelected(mode) { runOp(() => OPS.align(state, [...state.selectedNodeIds], mode)); }
  function insertPrompt() {
    const id = state.selectedPipeId, r = $('nodeQuickBar').getBoundingClientRect();
    const loop = state.computed.pipeResults[id].loopType;
    const types = Object.entries(D.EQUIP_DEFS).filter(([, d]) => !d.hidden && ['passthrough', 'distribution', 'hx'].includes(d.role) &&
      d.ports.some(p => p.flowDir !== 'out' && p.acceptLoops.includes(loop)) && d.ports.some(p => p.flowDir !== 'in' && p.acceptLoops.includes(loop))).map(([t]) => t);
    POP.pickEquip({ x: r.left, y: r.bottom + 6, title: '插入到這段管線', types: sortRec(types), recommended: recSet(), onPick: t => insertOn(id, t) });
  }
  const recSet = () => new Set((SCN.SCENARIOS[state.scenario] || SCN.SCENARIOS.cleanroom).recommended);
  const sortRec = types => { const r = recSet(); return types.sort((a, b) => (r.has(b) ? 1 : 0) - (r.has(a) ? 1 : 0)); };

  function startLink() {
    state.linkFrom = [...state.selectedNodeIds];
    const b = $('linkBanner');
    b.innerHTML = `<b>${state.linkFrom.length > 1 ? state.linkFrom.length + ' 台設備' : escHtml(nodeById(state.linkFrom[0]).tag)}</b> 要連到哪一台？點選目標設備 <button type="button" class="nq-btn" onclick="HF.cancelLink()">取消 Esc</button>`;
    b.hidden = false;
    $('canvasWrap').classList.add('linking');
    renderCanvas();
  }
  function cancelLink() {
    if (!state.linkFrom) return;
    state.linkFrom = null;
    $('linkBanner').hidden = true;
    $('canvasWrap').classList.remove('linking');
    renderCanvas();
  }
  function finishLink(targetId) {
    const from = state.linkFrom.filter(id => id !== targetId && nodeById(id));
    cancelLink();
    if (!from.length) return;
    const why = OPS.best(state, nodeById(from[0]), nodeById(targetId));
    const n = runOp(() => OPS.linkGroups(state, from, [targetId]));
    showToast(n ? `已接 ${n} 條管線到 ${nodeById(targetId).tag}` : `無法連線：${why.valid ? '兩者已相連' : why.reason}`);
  }

  // ---- Canvas Pointer Events & Explicit Tool Modes ----
  function clientToWorld(cx, cy) {
    const rect = $('cadSvg').getBoundingClientRect();
    return { x: (cx - rect.left - state.pan.x) / state.zoom, y: (cy - rect.top - state.pan.y) / state.zoom };
  }

  // anyPort：從卡片本體拉線（連線模式），放下時才挑起點接口
  function startPortConnection(fromId, fromPortId, e, anyPort) {
    const fromNode = nodeById(fromId);
    if (!fromNode) return;
    const fromPort = D.getPorts(fromNode).find(p => p.id === fromPortId);
    if (!fromPort) return;
    const srcPorts = anyPort ? D.getPorts(fromNode) : [fromPort], aPort = anyPort ? undefined : fromPortId;
    const ghostPipe = $('ghostPipe'), snapRing = $('snapRing'), tt = $('portTooltip'), wrap = $('canvasWrap');
    wrap.classList.add('connecting');
    ghostPipe.style.display = 'block';
    let target = null, result = null, last = e, moved = false;

    // 亮出可接的接口，其餘變淡
    const okPorts = new Set();
    state.nodes.forEach(n => {
      if (n.id === fromId) return;
      D.getPorts(n).forEach(pt => { if (srcPorts.some(sp => OPS.check(state, fromNode, sp, n, pt).valid)) okPorts.add(`${n.id}|${pt.id}`); });
    });
    $('nodesLayer').querySelectorAll('.port-hit').forEach(g => g.classList.add(okPorts.has(`${g.dataset.nodeId}|${g.dataset.portId}`) ? 'can' : 'cannot'));

    const onMove = ev => {
      last = ev;
      if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 6) moved = true;
      const wp = clientToWorld(ev.clientX, ev.clientY);
      target = null; result = null;
      let bd = 20 / state.zoom;
      state.nodes.forEach(n => {
        if (n.id === fromId) return;
        D.getPorts(n).forEach(pt => {
          const d = Math.hypot(wp.x - n.x - pt.x, wp.y - n.y - pt.y);
          if (d < bd) { bd = d; target = { node: n, port: pt }; }
        });
      });
      // 不必瞄準小圓點：落在卡片上就自動挑最合理的接口
      if (!target || !okPorts.has(`${target.node.id}|${target.port.id}`)) {
        const n = target ? target.node : state.nodes.find(x => { const b = OPS.box(x); return x.id !== fromId && wp.x >= b.x && wp.x <= b.x + b.w && wp.y >= b.y && wp.y <= b.y + b.h; });
        if (n) {
          const c = OPS.best(state, fromNode, n, { aPort });
          result = c;
          target = { node: n, port: c.valid ? (c.up === n ? c.pu : c.pd) : null };
        }
      } else {
        const c = OPS.best(state, fromNode, target.node, { aPort, bPort: target.port.id });
        result = c;
      }
      const tx = target && target.port ? target.node.x + target.port.x : wp.x, ty = target && target.port ? target.node.y + target.port.y : wp.y;
      const good = result && result.valid;
      const sp = good ? (result.up === fromNode ? result.pu : result.pd) : fromPort;
      ghostPipe.setAttribute('d', `M ${fromNode.x + sp.x} ${fromNode.y + sp.y} L ${tx} ${ty}`);
      ghostPipe.setAttribute('stroke', target ? (good ? '#15803D' : '#DC2626') : (D.LOOP_SYSTEMS[fromPort.loop] || D.LOOP_SYSTEMS.CHWS).color);
      snapRing.style.display = good ? 'block' : 'none';
      if (good) { snapRing.setAttribute('cx', tx); snapRing.setAttribute('cy', ty); }
      tt.textContent = target ? `${target.node.tag}${target.port ? ' · ' + target.port.name : ''} — ${result.reason}` : '放在設備上直接接管，放在空白處新增設備';
      tt.className = `port-tooltip ${target ? (good ? 'valid' : 'invalid') : ''}`;
      placeTooltip(ev.clientX, ev.clientY);
    };
    const cleanup = () => {
      wrap.classList.remove('connecting');
      ghostPipe.style.display = 'none'; snapRing.style.display = 'none'; tt.hidden = true;
      $('nodesLayer').querySelectorAll('.port-hit').forEach(g => g.classList.remove('can', 'cannot'));
    };
    const onUp = ev => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (target) {
        cleanup();
        if (!result.valid) { showToast(`無法連線：${result.reason}`); return; }
        pushHistory();
        const np = OPS.addPipe(state, result);
        OPS.tidyPorts(state, fromId); OPS.tidyPorts(state, target.node.id);
        state.selectedNodeIds = new Set();
        state.selectedPipeId = np.id;
        state.rightTab = 'prop';
        recomputeAndRender();
        showToast(`已建立 ${np.loopType} 連線`);
        return;
      }
      const r = $('cadSvg').getBoundingClientRect();
      const inside = ev.clientX > r.left && ev.clientX < r.right && ev.clientY > r.top && ev.clientY < r.bottom;
      if (!inside && moved) { cleanup(); return; }
      openNextPicker(fromNode, fromPort, moved ? ev : null, cleanup);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  // 從接口長出下一台：列出流體與方向都合法的設備
  function openNextPicker(fromNode, fromPort, ev, cleanup) {
    const isIn = fromPort.flowDir === 'in';
    const layer = (D.EQUIP_DEFS[fromNode.type] || {}).layer || 0;
    const types = Object.keys(D.EQUIP_DEFS).filter(t => {
      const d = D.EQUIP_DEFS[t];
      if (d.hidden) return false;
      const tmp = { id: '_tmp', type: t, tag: d.abbr, x: 0, y: 0 };
      return OPS.best({ nodes: [...state.nodes, tmp], pipes: state.pipes }, fromNode, tmp, { aPort: fromPort.id }).valid;
    });
    const rec = recSet();
    const dist = t => { const g = (D.EQUIP_DEFS[t].layer - layer) * (isIn ? -1 : 1); return g > 0 ? g * 0.1 : g === 0 ? (fromPort.loop === 'CW' ? 0 : 3) : 5; };
    types.sort((a, b) => (dist(a) - (rec.has(a) ? 2 : 0)) - (dist(b) - (rec.has(b) ? 2 : 0)));
    const wp = ev ? clientToWorld(ev.clientX, ev.clientY) : null;
    const px = ev ? ev.clientX : null;
    const pt = { x: $('cadSvg').getBoundingClientRect().left + state.pan.x + (fromNode.x + fromPort.x) * state.zoom, y: $('cadSvg').getBoundingClientRect().top + state.pan.y + (fromNode.y + fromPort.y) * state.zoom };
    POP.pickEquip({
      x: (px != null ? ev.clientX : pt.x) + 12, y: (px != null ? ev.clientY : pt.y) - 40,
      title: `${fromNode.tag} ${isIn ? '的上游' : '接下來'}`, types, recommended: rec, withCount: true, onClose: cleanup,
      onPick: (type, count, grouped) => {
        pushHistory();
        const n1 = nodeById(fromNode.id), sz = D.getSize(n1), nw = D.VIEW.compact ? 168 : 208;
        const split = grouped && count > 1 && !D.canGroup(D.EQUIP_DEFS[type]); // 集管、水槽等不能合成一張
        if (split) grouped = false;
        const cards = grouped ? 1 : count, pitch = D.VIEW.compact ? 76 : 180;
        const cx = wp ? wp.x + (isIn ? -nw / 2 : nw / 2) : n1.x + (isIn ? -90 - nw / 2 : sz.w + 90 + nw / 2);
        const cy = wp ? wp.y : n1.y + sz.h / 2;
        const ids = [];
        for (let i = 0; i < cards; i++) {
          const n = OPS.addNode(state, type, cx, cy + (i - (cards - 1) / 2) * pitch);
          if (grouped) n.qty = count;
          if (n1.zone) n.zone = n1.zone;
          OPS.link(state, n1.id, n.id, { aPort: fromPort.id });
          ids.push(n.id);
        }
        OPS.tidyPorts(state, n1.id); ids.forEach(id => OPS.tidyPorts(state, id));
        if (ids.length === 1) OPS.straighten(state, ids[0]);
        selectNodes(ids);
        recomputeAndRender();
        reveal([n1.id, ...ids]);
        showToast(`已新增並接好 ${ids.length} 台${D.EQUIP_DEFS[type].name}${grouped && count > 1 ? ` (×${count})` : ''}${split ? '；這種設備不能合成一張，已各畫一張' : ''}`);
      }
    });
  }

  function setupCanvasEvents() {
    const svg = $('cadSvg'), wrap = $('canvasWrap'), tt = $('portTooltip');
    let spaceHeld = false;

    window.addEventListener('keydown', e => {
      const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
      if (mod && key === 'f' && !e.altKey) { e.preventDefault(); toggleFind(true); return; }
      const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName);
      if (typing || POP.isOpen()) return;
      if (e.altKey) return;
      if (e.code === 'Space' && !mod) {
        // 用 Tab 移到按鈕上時，空白鍵仍是按下該按鈕
        if (document.activeElement?.matches('button:focus-visible, summary:focus-visible')) return;
        e.preventDefault(); spaceHeld = true; wrap.classList.add('panning');
      }
      if (mod) { /* 組合鍵不觸發工具切換 */ }
      else if (key === 'v') setToolMode('select');
      else if (key === 'c') setToolMode('connect');
      else if (key === 'm') setToolMode('marquee');
      else if (key === 'h') setToolMode('pan');
      else if (key === 't') toggleTable();
      else if (key === 'f') toggleFocus();
      if (mod && key === 'a') { e.preventDefault(); selectNodes(state.nodes.map(n => n.id)); renderCanvas(); renderInspector(); return; }
      const arrow = !mod && { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (arrow && state.selectedNodeIds.size) {
        e.preventDefault();
        if (!e.repeat) pushHistory();
        const k = e.shiftKey ? 50 : 10;
        state.selectedNodeIds.forEach(id => { const n = nodeById(id); n.x += arrow[0] * k; n.y += arrow[1] * k; });
        renderCanvas(); persistState();
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && (state.selectedNodeIds.size || state.selectedPipeId)) {
        e.preventDefault(); deleteSelected();
      }
      if (mod && key === 'd') { e.preventDefault(); duplicateSelected(); return; }
      if (mod && !e.shiftKey && key === 'z') { e.preventDefault(); undo(); }
      if (mod && (key === 'y' || (e.shiftKey && key === 'z'))) { e.preventDefault(); redo(); }
      if (e.key === 'Escape') { closeInlineSpec(); setMenu('fileMenu', 'fileMenuBtn', false); setMenu('viewMenu', 'viewMenuBtn', false); toggleFind(false); if (state.loopFilter !== 'all') setLoopFilter('all'); cancelLink(); setToolMode('select'); }
    });
    window.addEventListener('keyup', e => { if (e.code === 'Space') { spaceHeld = false; wrap.classList.remove('panning'); } });
    window.addEventListener('blur', () => { spaceHeld = false; wrap.classList.remove('panning'); });
    svg.addEventListener('contextmenu', e => e.preventDefault());

    svg.addEventListener('mousemove', e => {
      const portEl = e.target.closest('.port-hit');
      if (portEl && !wrap.classList.contains('connecting')) {
        const node = state.nodes.find(n => n.id === portEl.dataset.nodeId);
        const pt = node && D.getPorts(node).find(x => x.id === portEl.dataset.portId);
        if (node && pt) {
          tt.textContent = `${node.tag} · ${pt.name} (${pt.loop}/${pt.flowDir === 'out' ? '出' : (pt.flowDir === 'in' ? '進' : '雙向')})　點一下新增下一台，拖曳接管`;
          tt.className = 'port-tooltip';
          placeTooltip(e.clientX, e.clientY);
          return;
        }
      }
      if (!wrap.classList.contains('connecting')) tt.hidden = true;
    });

    svg.addEventListener('wheel', e => {
      e.preventDefault();
      const dy = e.deltaY * (e.deltaMode === 1 ? 33 : 1);
      const factor = Math.exp(-Math.max(-120, Math.min(120, dy)) * 0.0022); // 觸控板小量連續捲動不會暴衝
      const newZoom = Math.min(2.5, Math.max(0.12, state.zoom * factor));
      const rect = svg.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      state.pan.x = mx - (mx - state.pan.x) * (newZoom / state.zoom);
      state.pan.y = my - (my - state.pan.y) * (newZoom / state.zoom);
      state.zoom = newZoom;
      applyView();
    }, { passive: false });

    svg.addEventListener('mousedown', e => {
      closeInlineSpec();
      if (!$('canvasFindBar').hidden) toggleFind(false);
      setMenu('fileMenu', 'fileMenuBtn', false); setMenu('viewMenu', 'viewMenuBtn', false);
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      const zPill = e.target.closest('.zone-pill');
      if (zPill && e.button === 0) {
        e.stopPropagation();
        const zName = zPill.dataset.zone;
        const zIds = state.nodes.filter(n => String(n.zone || '').trim() === zName).map(n => n.id);
        selectNodes(zIds); renderCanvas(); renderInspector();
        showToast(`已選取「${zName}」共 ${zIds.length} 台設備`);
        return;
      }

      if (e.button === 1 || e.button === 2 || spaceHeld || state.toolMode === 'pan') {
        const startX = e.clientX - state.pan.x, startY = e.clientY - state.pan.y;
        wrap.classList.add('panning');
        const onMove = ev => { state.pan.x = ev.clientX - startX; state.pan.y = ev.clientY - startY; applyView(); };
        const onUp = () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); wrap.classList.remove('panning'); };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return;
      }

      if (state.linkFrom) {
        const t = e.target.closest('.svg-node');
        if (t) { finishLink(t.dataset.nodeId); return; }
      }

      const portEl = e.target.closest('.port-hit');
      if (portEl && e.button === 0) {
        e.stopPropagation();
        startPortConnection(portEl.dataset.nodeId, portEl.dataset.portId, e);
        return;
      }

      if ((state.toolMode === 'marquee' || e.shiftKey) && (e.target === svg || e.target.id === 'gridBg')) {
        const keep = e.shiftKey ? [...state.selectedNodeIds] : [];
        const sx = e.clientX, sy = e.clientY, box = $('marqueeBox');
        box.style.left = `${sx}px`; box.style.top = `${sy}px`; box.style.width = '0px'; box.style.height = '0px';
        box.hidden = false;
        let ex = sx, ey = sy;
        const onMove = ev => {
          ex = ev.clientX; ey = ev.clientY;
          box.style.left = `${Math.min(sx, ex)}px`; box.style.top = `${Math.min(sy, ey)}px`;
          box.style.width = `${Math.abs(ex - sx)}px`; box.style.height = `${Math.abs(ey - sy)}px`;
        };
        const onUp = () => {
          window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp);
          box.hidden = true;
          const w1 = clientToWorld(Math.min(sx, ex), Math.min(sy, ey));
          const w2 = clientToWorld(Math.max(sx, ex), Math.max(sy, ey));
          const hits = state.nodes.filter(n => {
            const b = OPS.box(n);
            const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
            return cx >= w1.x && cx <= w2.x && cy >= w1.y && cy <= w2.y;
          }).map(n => n.id);
          selectNodes([...new Set([...keep, ...hits])]);
          if (state.toolMode === 'marquee' && hits.length) setToolMode('select'); // 選完直接可拖

          renderCanvas();
          renderInspector();
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return;
      }

      const nodeEl = e.target.closest('.svg-node');
      if (nodeEl && e.button === 0) {
        e.stopPropagation();
        const nodeId = nodeEl.dataset.nodeId;
        if (state.toolMode === 'connect') {
          const ports = D.getPorts(nodeById(nodeId));
          const out = ports.filter(x => x.flowDir !== 'in');
          const first = out.find(x => x.loop !== 'CHWR') || out[0] || ports[0];
          startPortConnection(nodeId, first.id, e, true);
          return;
        }
        if (e.shiftKey) {
          if (state.selectedNodeIds.has(nodeId)) state.selectedNodeIds.delete(nodeId);
          else state.selectedNodeIds.add(nodeId);
        } else if (!state.selectedNodeIds.has(nodeId)) {
          state.selectedNodeIds = new Set([nodeId]);
        }
        state.selectedPipeId = null;
        state.rightTab = state.selectedNodeIds.size ? 'prop' : 'overview';
        renderCanvas();
        renderInspector();

        const movingNodes = state.nodes.filter(n => state.selectedNodeIds.has(n.id));
        const origPos = movingNodes.map(n => ({ id: n.id, x: n.x, y: n.y }));
        const startW = clientToWorld(e.clientX, e.clientY);
        let moved = false;

        const onMove = ev => {
          const curW = clientToWorld(ev.clientX, ev.clientY);
          const dx = curW.x - startW.x, dy = curW.y - startW.y;
          if (!moved && Math.hypot(dx, dy) > 4) { moved = true; pushHistory(); }
          if (moved) {
            origPos.forEach(o => {
              const target = state.nodes.find(x => x.id === o.id);
              if (target) { target.x = snapG(o.x + dx); target.y = snapG(o.y + dy); }
            });
            if (origPos.length === 1) OPS.straighten(state, origPos[0].id, 8);
            renderDrag(movingNodes);
          }
        };
        const onUp = () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          if (moved) {
            // 放手後重排相鄰集管的出口次序，支管不交叉
            const nb = new Set();
            state.pipes.forEach(p => { if (state.selectedNodeIds.has(p.fromId) || state.selectedNodeIds.has(p.toId)) { nb.add(p.fromId); nb.add(p.toId); } });
            nb.forEach(id => OPS.tidyPorts(state, id));
            recomputeAndRender();
          }
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return;
      }

      const pipeEl = e.target.closest('.svg-pipe-group');
      if (pipeEl && e.button === 0) {
        e.stopPropagation();
        cancelLink();
        state.selectedNodeIds = new Set();
        state.selectedPipeId = pipeEl.dataset.pipeId;
        state.rightTab = 'prop';
        renderCanvas();
        renderInspector();
        return;
      }

      // Click empty background -> pan if dragged, else deselect
      const startX = e.clientX - state.pan.x, startY = e.clientY - state.pan.y;
      let panned = false;
      const onMove = ev => { panned = true; wrap.classList.add('panning'); state.pan.x = ev.clientX - startX; state.pan.y = ev.clientY - startY; applyView(); };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        wrap.classList.remove('panning');
        if (!panned && state.linkFrom) cancelLink();
        else if (!panned) {
          state.selectedNodeIds = new Set();
          state.selectedPipeId = null;
          state.rightTab = 'overview';
          renderCanvas();
          renderInspector();
        }
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
  }

  // ---- 排版與視圖 ----
  function autoLayout() {
    if (!state.nodes.length) return;
    runOp(() => OPS.autoLayout(state, state.computed));
    fitToScreen();
    showToast('已依水流方向重新排版');
  }

  function setCardMode(mode) {
    const on = mode === 'compact';
    if (D.VIEW.compact === on) return;
    pushHistory();
    OPS.setCompact(state, on);
    if (state.labelMode !== 'off') state.labelMode = on ? 'dn' : 'full';
    syncViewUI();
    recomputeAndRender();
    fitToScreen();
  }
  function setLabelMode(m) { state.labelMode = m; syncViewUI(); renderCanvas(); persistState(); }
  function toggleReturn() { state.showReturn = !state.showReturn; syncViewUI(); renderCanvas(); persistState(); }
  function toggleZones() { state.showZones = !state.showZones; syncViewUI(); renderZones(); persistState(); }
  function setLoopFilter(f) { state.loopFilter = state.loopFilter === f && f !== 'all' ? 'all' : f; renderCanvas(); }
  function setSchedFilter(f) { state.schedFilter = f; renderInspector(); }
  function insertBlock(key) {
    const r = $('canvasWrap').getBoundingClientRect();
    const wx = (r.width * 0.42 - state.pan.x) / state.zoom;
    const wy = (r.height * 0.42 - state.pan.y) / state.zoom;
    const res = runOp(() => {
      const out = OPS.insertBlock(state, key, wx, wy);
      if (out) selectNodes(out.ids);
      return out;
    });
    if (res) { reveal(res.ids); showToast(`已插入「${res.label}」(${res.ids.length} 台設備已接管)`); }
  }
  let findHitIds = [];
  function renderFindList() {
    const q = $('canvasFindInput').value.trim().toLowerCase();
    const comp = state.computed;
    const all = state.nodes.filter(n => {
      if (!q) return true;
      const d = D.EQUIP_DEFS[n.type] || {};
      const flags = [n.isStandby ? '備用' : '', comp.orphanIds.includes(n.id) ? '未連線 孤立' : '',
        (comp.hxCrossIds.includes(n.id) || comp.freezeIds.includes(n.id) || comp.npshWarnIds?.includes(n.id) || comp.overloadSourceIds?.includes(n.id) || comp.valveAuth?.[n.id]?.lowAuth) ? '告警 警示' : '',
        [...(comp.inEdges[n.id] || []), ...(comp.outEdges[n.id] || [])].some(e => comp.pipeResults[e.pipe.id]?.warning) ? '超標 告警' : ''].join(' ');
      return `${n.tag || ''} ${d.name || ''} ${d.abbr || ''} ${n.zone || ''} ${flags}`.toLowerCase().includes(q);
    });
    findHitIds = all.map(n => n.id);
    const meta = all.length ? `<div class="cf-meta"><span>找到 ${all.length} 台${all.length > 24 ? '（顯示前 24）' : ''}</span><button type="button" class="link-btn" onclick="HF.selectFindHits()">全選這 ${all.length} 台</button></div>` : '';
    $('canvasFindList').innerHTML = all.length
      ? meta + all.slice(0, 24).map((n, i) => `<button type="button" class="cf-item${i === 0 ? ' act' : ''}" data-nid="${n.id}"><b>${escHtml(n.tag || n.type)}</b><span>${escHtml(n.zone || (D.EQUIP_DEFS[n.type] || {}).name || '')}</span></button>`).join('')
      : '<div class="hf-pop-empty">找不到符合的設備</div>';
  }
  function selectFindHits() {
    if (!findHitIds.length) return;
    toggleFind(false); selectNodes(findHitIds); renderCanvas(); renderInspector();
    showToast(`已選取 ${findHitIds.length} 台設備，可於右側批次修改`);
  }
  function toggleCapUnit() { state.capUnit = state.capUnit === 'RT' ? 'kW' : 'RT'; renderInspector(); TBL.render(); }
  function setNodeValve(id, val) {
    const n = nodeById(id); if (!n) return;
    pushHistory(); applyValveType(n, val); recomputeAndRender();
    showToast(`已將 ${n.tag} 切換為 ${val === 'picv' ? 'PICV' : (val === 'cv2' ? '電動二通閥' : '無控制閥')}`);
  }
  function setNodeValveDp(id, key, dp) {
    const n = nodeById(id); if (!n) return;
    pushHistory(); n.trimDp = { ...(n.trimDp || {}), [key]: Math.max(0, Number(dp) || 0) };
    recomputeAndRender(); showToast(`已將 ${n.tag} 閥壓降設為 ${dp} kPa`);
  }
  function toggleNodeValve(id) {
    const n = nodeById(id); if (!n) return;
    setNodeValve(id, valveTypeOf(n) === 'picv' ? 'cv2' : 'picv');
  }
  function setBatchValve(val) {
    const ts = [...state.selectedNodeIds].map(nodeById).filter(n => n && D.EQUIP_DEFS[n.type]?.role === 'terminal');
    if (!ts.length) return;
    pushHistory(); ts.forEach(n => applyValveType(n, val));
    recomputeAndRender(); showToast(`已將 ${ts.length} 台末端切換為 ${val === 'picv' ? 'PICV' : '電動二通閥'}`);
  }
  function fixAllLowAuth(mode) {
    const vaMap = state.computed.valveAuth || {};
    const ids = Object.keys(vaMap).filter(id => !vaMap[id].isPicv && vaMap[id].authority < 0.5);
    if (!ids.length) { showToast('目前沒有閥權度偏低的末端'); return; }
    pushHistory();
    ids.forEach(id => {
      const n = nodeById(id); if (!n) return;
      if (mode === 'picv') applyValveType(n, 'picv');
      else n.trimDp = { ...(n.trimDp || {}), cv2: vaMap[id].recDpKpa };
    });
    recomputeAndRender();
    showToast(mode === 'picv' ? `已將 ${ids.length} 台末端改用 PICV` : `已自動調高 ${ids.length} 台二通閥 ΔP 至 β=50%`);
  }
  function applyAllSuggestedRt() {
    const si = state.computed.sourceInfo || {};
    const ids = Object.keys(si).filter(id => si[id].sugRt && si[id].loadPct != null && si[id].loadPct > 100);
    if (!ids.length) { showToast('目前沒有超載主機'); return; }
    pushHistory();
    ids.forEach(id => { const n = nodeById(id); if (n) n.capRt = si[id].sugRt; });
    recomputeAndRender();
    showToast(`已套用建議容量至 ${ids.length} 台超載主機`);
  }
  function syncRedundancyToPlant() {
    const redMap = { '1+1': [1, 1], '2+1': [2, 1], '3+1': [3, 1], '2+0': [2, 0] };
    const [dN, sN] = redMap[state.redundancy] || [2, 1];
    const targets = state.nodes.filter(n => !n.isStandby && (D.EQUIP_DEFS[n.type]?.role === 'source' || n.type === 'PRI_PUMP') && D.dutyUnits(n) + D.standbyUnits(n) >= 2);
    if (!targets.length) { showToast('目前圖面是單台獨立配置，請直接點選主機修改台數或勾選備用'); return; }
    pushHistory();
    targets.forEach(n => { n.qty = dN; n.standby = sN; OPS.fixStandby(n); });
    recomputeAndRender();
    showToast(`已同步 ${dN}運${sN}備 至 ${targets.length} 組群組設備`);
  }
  function closeInlineSpec() { const p = $('inlineSpecPop'); if (p) p.hidden = true; }
  function openInlineSpec(kind, id) {
    const pop = $('inlineSpecPop');
    if (!pop) return;
    if (kind === 'node') {
      const n = nodeById(id); if (!n) return;
      const def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;
      const isTerm = def.role === 'terminal', isSrc = def.role === 'source', isPump = def.cat === 'cat_pump';
      const vt = isTerm ? valveTypeOf(n) : null;
      pop.innerHTML = `<div class="hf-pop-h"><b>${escHtml(n.tag || def.abbr)} · 快速改規</b><button type="button" class="hf-pop-x" onclick="HF.closeInlineSpec()">✕</button></div>
        <div class="f-stack">
          <div class="field"><label>編號 Tag</label><input type="text" id="isTag" class="sel-sm" value="${escHtml(n.tag || '')}"></div>
          <div class="f-row2">
            ${D.canGroup(def) ? `<div class="field"><label>運轉台數</label><input type="number" id="isQty" class="sel-sm mono" min="1" value="${D.dutyUnits(n)}"></div>` : ''}
            ${isTerm ? `<div class="field"><label>單台能力 (kW)</label><input type="number" id="isVal" class="sel-sm mono" min="0" step="10" value="${n.kw ?? def.defaultKw}"></div>` : ''}
            ${isSrc ? `<div class="field"><label>額定容量 (RT)</label><input type="number" id="isVal" class="sel-sm mono" min="0" step="25" value="${n.capRt || ''}" placeholder="自動"></div>` : ''}
            ${isPump ? `<div class="field"><label>泵效率 (%)</label><input type="number" id="isVal" class="sel-sm mono" min="30" max="92" value="${Math.round((Number(n.eta) || def.eta || 0.75) * 100)}"></div>` : ''}
          </div>
          ${(isTerm || isSrc || def.role === 'hx') ? `<div class="f-row2"><div class="field"><label>設計 ΔT (°C)</label><input type="number" id="isDt" class="sel-sm mono" min="0.5" step="0.5" value="${n.dt ?? def.defaultDt}"></div><div class="field"><label>區域 Zone</label><input type="text" id="isZone" list="zoneDatalist" class="sel-sm" value="${escHtml(n.zone || '')}"></div></div>` : `<div class="field"><label>區域 Zone</label><input type="text" id="isZone" list="zoneDatalist" class="sel-sm" value="${escHtml(n.zone || '')}"></div>`}
          ${vt ? `<div class="qfix-bar"><div class="seg-sm"><button type="button" id="isCv2" class="${vt !== 'picv' ? 'on' : ''}">2WV</button><button type="button" id="isPicv" class="${vt === 'picv' ? 'on' : ''}">PICV</button></div></div>` : ''}
          <div class="f-row2"><button type="button" class="btn" onclick="HF.togglePane('right');HF.closeInlineSpec()">展開面板</button><button type="button" class="btn primary" id="isOk">套用 Enter</button></div>
        </div>`;
      const apply = () => {
        pushHistory();
        n.tag = $('isTag').value;
        if ($('isQty')) n.qty = Math.max(1, Math.round(Number($('isQty').value) || 1));
        if ($('isVal')) {
          if (isTerm) n.kw = Math.max(0, Number($('isVal').value) || 0);
          else if (isSrc) n.capRt = $('isVal').value === '' ? null : Math.max(0, Number($('isVal').value) || 0);
          else if (isPump) n.eta = Math.min(0.92, Math.max(0.3, (Number($('isVal').value) || 75) / 100));
        }
        if ($('isDt')) n.dt = Math.max(0.5, Number($('isDt').value) || def.defaultDt);
        if ($('isZone')) { const z = $('isZone').value.trim(); if (z) n.zone = z; else delete n.zone; }
        OPS.fixStandby(n);
        closeInlineSpec(); recomputeAndRender();
      };
      $('isOk').onclick = apply;
      if ($('isCv2')) $('isCv2').onclick = () => { setNodeValve(n.id, 'cv2'); openInlineSpec('node', n.id); };
      if ($('isPicv')) $('isPicv').onclick = () => { setNodeValve(n.id, 'picv'); openInlineSpec('node', n.id); };
      pop.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); apply(); } if (ev.key === 'Escape') closeInlineSpec(); };
      const r = $('cadSvg').getBoundingClientRect(), sz = D.getSize(n);
      pop.hidden = false;
      pop.style.left = `${Math.max(12, Math.min(r.left + state.pan.x + (n.x + sz.w / 2) * state.zoom - 145, window.innerWidth - 304))}px`;
      pop.style.top = `${Math.max(60, Math.min(r.top + state.pan.y + (n.y + sz.h) * state.zoom + 8, window.innerHeight - pop.offsetHeight - 12))}px`;
      ($('isVal') || $('isTag')).focus(); ($('isVal') || $('isTag')).select();
    } else if (kind === 'pipe') {
      const p = state.pipes.find(x => x.id === id); if (!p) return;
      const pr = state.computed.pipeResults[id];
      pop.innerHTML = `<div class="hf-pop-h"><b>管段快速改規 · DN${pr.dn}</b><button type="button" class="hf-pop-x" onclick="HF.closeInlineSpec()">✕</button></div>
        <div class="f-stack">
          <div class="field"><label>單程管長 (m)</label><input type="number" id="isLen" class="sel-sm mono" min="0" step="1" value="${p.lengthM ?? 15}"></div>
          <div class="chips" style="margin-top:0;">${[5, 10, 15, 25, 40, 60].map(v => `<button type="button" class="chip" onclick="document.getElementById('isLen').value=${v}">${v}m</button>`).join('')}</div>
          <div class="field"><label>管徑覆寫</label><select id="isDn" class="sel-sm"><option value="">自動 (推薦 DN${pr.autoDn})</option>${(D.MATERIALS[p.material] || D.MATERIALS.steel).sizes.map(s => `<option value="${s.dn}" ${Number(p.manualDn) === s.dn ? 'selected' : ''}>DN${s.dn}</option>`).join('')}</select></div>
          <button type="button" class="btn primary" id="isOk">套用 Enter</button>
        </div>`;
      const apply = () => {
        pushHistory();
        p.lengthM = Math.max(0, Number($('isLen').value) || 0);
        p.manualDn = $('isDn').value ? Number($('isDn').value) : null;
        closeInlineSpec(); recomputeAndRender();
      };
      $('isOk').onclick = apply;
      pop.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); apply(); } if (ev.key === 'Escape') closeInlineSpec(); };
      const r = $('cadSvg').getBoundingClientRect(), g = state.geoms[id] || { mx: 300, my: 200 };
      pop.hidden = false;
      pop.style.left = `${Math.max(12, Math.min(r.left + state.pan.x + g.mx * state.zoom - 145, window.innerWidth - 304))}px`;
      pop.style.top = `${Math.max(60, Math.min(r.top + state.pan.y + g.my * state.zoom + 18, window.innerHeight - pop.offsetHeight - 12))}px`;
      $('isLen').focus(); $('isLen').select();
    }
  }
  function toggleFind(force) {
    const bar = $('canvasFindBar');
    const open = force != null ? force : bar.hidden;
    bar.hidden = !open;
    if (open) { renderFindList(); $('canvasFindInput').focus(); $('canvasFindInput').select(); }
  }
  function syncViewUI() {
    const c = D.VIEW.compact;
    setOn($('cardCompactBtn'), c); setOn($('cardDetailBtn'), !c);
    document.querySelectorAll('#labelSeg button').forEach(b => setOn(b, b.dataset.label === state.labelMode));
    setOn($('returnBtn'), state.showReturn);
    if ($('zonesToggleBtn')) setOn($('zonesToggleBtn'), state.showZones);
    setOn($('routeOrthoBtn'), state.routeStyle === 'ortho');
    setOn($('routeCurveBtn'), state.routeStyle === 'curve');
    $('loopToggleBtn').textContent = state.loopFactor === 2 ? '供回 ×2' : '單程 ×1';
    $('loopToggleBtn').classList.toggle('warn-on', state.loopFactor === 2);
  }
  function toggleViewMenu(e) {
    e.stopPropagation();
    const m = $('viewMenu'); setMenu('viewMenu', 'viewMenuBtn', m.hidden);
    if (!m.hidden) {
      const b = $('viewMenuBtn').getBoundingClientRect(), w = $('canvasWrap').getBoundingClientRect();
      m.style.left = `${Math.min(b.left - w.left, w.width - m.offsetWidth - 8)}px`;
      m.style.bottom = `${w.bottom - b.top + 8}px`;
    }
  }
  // 收合面板時畫布左緣會移動，平移補回來，圖面看起來不動
  function keepView(fn) {
    const x0 = $('cadSvg').getBoundingClientRect().left;
    fn();
    state.pan.x += x0 - $('cadSvg').getBoundingClientRect().left;
    applyView();
  }
  function toggleFocus() {
    const ws = $('workspace');
    const on = !(ws.classList.contains('palette-collapsed') && ws.classList.contains('inspector-collapsed'));
    keepView(() => { ws.classList.toggle('palette-collapsed', on); ws.classList.toggle('inspector-collapsed', on); });
    $('btnOpenLeft').hidden = !on; $('btnOpenRight').hidden = !on;
    setOn($('focusBtn'), on);
  }
  function toggleTable(on) {
    const open = TBL.toggle(on);
    setOn($('tableBtn'), open);
    $('canvasWrap').classList.toggle('with-table', open);
    applyView();
  }
  function locate(kind, id) {
    if (kind === 'node') selectNodes([id]);
    else { state.selectedNodeIds = new Set(); state.selectedPipeId = id; state.rightTab = 'prop'; }
    const g = state.geoms[id], n = nodeById(id);
    const cx = n ? n.x + D.getSize(n).w / 2 : g.mx, cy = n ? n.y + D.getSize(n).h / 2 : g.my;
    const r = $('cadSvg').getBoundingClientRect();
    state.zoom = Math.max(state.zoom, D.VIEW.compact ? 0.9 : 0.7);
    state.pan.x = r.width / 2 - cx * state.zoom; state.pan.y = r.height / 2 - cy * state.zoom;
    renderCanvas(); renderInspector(); TBL.render();
  }
  // 新設備落在畫面外時，把畫面平移過去（放不下才縮小）
  function reveal(ids) {
    const b = OPS.bounds(state, ids), r = $('cadSvg').getBoundingClientRect(), z = state.zoom, m = 60;
    if (!b) return;
    if (b.w * z > r.width - 2 * m || b.h * z > r.height - 2 * m) { fitTo(b); renderCanvas(); return; }
    const x = b.x * z + state.pan.x, y = b.y * z + state.pan.y;
    state.pan.x += Math.max(0, m - x) - Math.max(0, x + b.w * z - (r.width - m));
    state.pan.y += Math.max(0, m - y) - Math.max(0, y + b.h * z - (r.height - m));
    applyView();
  }
  function selectOrphans() {
    selectNodes(state.computed.orphanIds);
    fitTo(OPS.bounds(state, state.computed.orphanIds));
    renderCanvas(); renderInspector();
  }

  function fitTo(b) {
    const rect = $('cadSvg').getBoundingClientRect();
    const padX = 40, padT = 60, padB = 64;
    const z = Math.min(1.15, Math.max(0.12, Math.min((rect.width - padX * 2) / Math.max(200, b.w), (rect.height - padT - padB) / Math.max(120, b.h))));
    state.zoom = z;
    state.pan.x = rect.width / 2 - (b.x + b.w / 2) * z;
    state.pan.y = padT + (rect.height - padT - padB) / 2 - (b.y + b.h / 2) * z;
    applyView();
  }
  function fitToScreen() { if (state.nodes.length) fitTo(OPS.bounds(state, state.nodes.map(n => n.id))); }

  function zoomTo(newZoom) {
    const rect = $('cadSvg').getBoundingClientRect();
    newZoom = Math.min(2.5, Math.max(0.12, newZoom));
    const cx = rect.width / 2, cy = rect.height / 2;
    state.pan.x = cx - (cx - state.pan.x) * (newZoom / state.zoom);
    state.pan.y = cy - (cy - state.pan.y) * (newZoom / state.zoom);
    state.zoom = newZoom;
    applyView();
  }
  const zoomBy = f => zoomTo(state.zoom * f);

  // ---- Field & State Controllers ----
  function stepNodeField(id, field, delta, minVal) {
    const n = state.nodes.find(x => x.id === id);
    if (!n) return;
    pushHistory();
    n[field] = Math.max(minVal, Number(((Number(n[field]) || (field === 'qty' ? 1 : 0)) + delta).toFixed(2)));
    OPS.fixStandby(n);
    recomputeAndRender();
  }
  function updatePipeField(id, field, val) {
    const p = state.pipes.find(x => x.id === id);
    if (!p) return;
    p[field] = val;
    recomputeAndRender(false);
  }
  function stepPipeField(id, field, delta, minVal) {
    const p = state.pipes.find(x => x.id === id);
    if (!p) return;
    pushHistory();
    p[field] = Math.max(minVal, Number(((Number(p[field]) || 0) + delta).toFixed(1)));
    recomputeAndRender();
  }
  function setPipeVal(id, field, val) {
    const p = state.pipes.find(x => x.id === id);
    if (!p) return;
    pushHistory();
    p[field] = val;
    recomputeAndRender();
  }

  function duplicateSelected() {
    const ids = [...state.selectedNodeIds];
    if (!ids.length) return;
    pushHistory();
    const b = OPS.bounds(state, ids);
    const add = OPS.copyNodes(state, ids, 0, b.h + 24, false); // 群組內部管線一併複製
    OPS.separate(state, new Set(add));
    selectNodes(add);
    recomputeAndRender();
    reveal(add);
    showToast(`已複製 ${add.length} 台設備`);
  }

  function deleteSelected() {
    if (!state.selectedNodeIds.size && !state.selectedPipeId) return;
    pushHistory();
    if (state.selectedNodeIds.size) {
      state.nodes = state.nodes.filter(n => !state.selectedNodeIds.has(n.id));
      state.pipes = state.pipes.filter(p => !state.selectedNodeIds.has(p.fromId) && !state.selectedNodeIds.has(p.toId));
      state.selectedNodeIds = new Set();
    }
    if (state.selectedPipeId) {
      state.pipes = state.pipes.filter(p => p.id !== state.selectedPipeId);
      state.selectedPipeId = null;
    }
    state.rightTab = 'overview';
    recomputeAndRender();
  }

  function syncScenarioUI() {
    $('projNameInput').value = state.projectName;
    $('fluidSelect').value = state.fluidKey;
    document.querySelectorAll('.scen-btn').forEach(b => setOn(b, b.dataset.scen === state.scenario, 'aria-selected'));
    buildPalette();
  }

  function switchScenario(key, reload) {
    const cfg = SCN.SCENARIOS[key];
    if (!cfg) return;
    if (!reload && key === state.scenario && state.nodes.length) {
      showToast(`目前就是「${cfg.short}」情境；要重新載入範本請用「檔案 ▾」`, 3500);
      return;
    }
    setMenu('fileMenu', 'fileMenuBtn', false);
    const wasDirty = state.isDirty;
    pushHistory();
    state.scenario = key;
    state.projectName = cfg.name;
    state.diversity = cfg.diversity;
    state.redundancy = cfg.redundancy;
    state.fluidKey = cfg.fluidKey;
    const tpl = cfg.template();
    const isLarge = tpl.nodes.length > 16;
    D.VIEW.compact = isLarge;
    state.labelMode = isLarge ? 'dn' : 'full';
    state.loopFilter = 'all';
    state.nodes = tpl.nodes;
    state.pipes = tpl.pipes;
    if (isLarge) {
      state.computed = HYD.solveNetwork(state);
      OPS.autoLayout(state, state.computed);
    }
    syncViewUI();
    state.selectedNodeIds = new Set();
    state.selectedPipeId = null;
    state.rightTab = 'overview';
    syncScenarioUI();
    recomputeAndRender();
    fitToScreen();
    markClean();
    replacedToast(`已載入範本：${cfg.name} (${state.nodes.length} 台設備 / ${state.pipes.length} 條管線)`, wasDirty);
  }

  function loadCase(key) {
    setMenu('fileMenu', 'fileMenuBtn', false);
    const wasDirty = state.isDirty;
    pushHistory();
    D.VIEW.compact = true;
    const c = SCN.buildCase(key);
    Object.assign(state, { scenario: c.scenario, projectName: c.name, redundancy: c.redundancy, diversity: 1, fluidKey: 'water', nodes: c.nodes, pipes: c.pipes, labelMode: 'dn' });
    selectNodes([]);
    state.computed = HYD.solveNetwork(state);
    OPS.autoLayout(state, state.computed);
    syncScenarioUI(); syncViewUI();
    recomputeAndRender();
    fitToScreen();
    markClean();
    replacedToast(`已開啟：${c.name}`, wasDirty);
  }

  function setToolMode(mode) {
    state.toolMode = mode;
    const wrap = $('canvasWrap');
    wrap.classList.remove('mode-select', 'mode-connect', 'mode-marquee', 'mode-pan');
    wrap.classList.add(`mode-${mode}`);
    document.querySelectorAll('.mode-btn').forEach(b => setOn(b, b.dataset.mode === mode));
  }

  function setRouteStyle(style) { state.routeStyle = style; syncViewUI(); renderCanvas(); persistState(); }
  function toggleLoopFactor() { pushHistory(); state.loopFactor = state.loopFactor === 2 ? 1 : 2; syncViewUI(); recomputeAndRender(); }

  function toggleCriticalHighlight() {
    state.showCritical = !state.showCritical;
    $('critToggleBtn').classList.toggle('warn-on', state.showCritical);
    $('critToggleBtn').setAttribute('aria-pressed', state.showCritical);
    renderCanvas();
  }

  function toggleFlowAnim() {
    state.showFlowAnim = !state.showFlowAnim;
    setOn($('flowAnimBtn'), state.showFlowAnim);
    renderCanvas();
  }

  function setRightTab(tab) { state.rightTab = tab; renderInspector(); }

  function togglePane(side) {
    const ws = $('workspace');
    keepView(() => {
      if (side === 'left') { const c = ws.classList.toggle('palette-collapsed'); $('btnOpenLeft').hidden = !c; }
      else { const c = ws.classList.toggle('inspector-collapsed'); $('btnOpenRight').hidden = !c; }
    });
    setOn($('focusBtn'), ws.classList.contains('palette-collapsed') && ws.classList.contains('inspector-collapsed'));
  }

  function toggleCat(catId) {
    state.collapsedCats[catId] = !state.collapsedCats[catId];
    buildPalette();
  }

  function toggleFileMenu(e) {
    e.stopPropagation();
    const m = $('fileMenu'); setMenu('fileMenu', 'fileMenuBtn', m.hidden);
    setMenu('viewMenu', 'viewMenuBtn', false);
    if (m.hidden) return;
    const b = $('fileMenuBtn').getBoundingClientRect();
    m.style.left = `${Math.max(8, Math.min(b.left, window.innerWidth - m.offsetWidth - 8))}px`;
    m.style.top = `${Math.max(8, Math.min(b.bottom + 6, window.innerHeight - m.offsetHeight - 8))}px`;
  }
  // 提示框預設在游標右側，靠邊時翻到左側並夾在視窗內
  function placeTooltip(x, y) {
    const tt = $('portTooltip');
    tt.hidden = false;
    const w = tt.offsetWidth, h = tt.offsetHeight;
    const left = x + 14 + w > window.innerWidth - 8 ? x - 14 - w : x + 14;
    tt.style.left = `${Math.max(8, Math.min(left, window.innerWidth - w - 8))}px`;
    tt.style.top = `${Math.max(8, Math.min(y - h / 2, window.innerHeight - h - 8))}px`;
  }
  document.addEventListener('click', e => { setMenu('fileMenu', 'fileMenuBtn', false); if (!e.target.closest('#viewMenu')) setMenu('viewMenu', 'viewMenuBtn', false); });

  function clearCanvas() {
    if (!state.nodes.length) { showToast('畫布已經是空的'); return; }
    const wasDirty = state.isDirty, count = state.nodes.length;
    pushHistory();
    state.nodes = []; state.pipes = [];
    state.selectedNodeIds = new Set();
    state.selectedPipeId = null;
    state.rightTab = 'overview';
    recomputeAndRender();
    replacedToast(`已清空 ${count} 台設備`, wasDirty);
  }
  function addFirstChiller() {
    Object.assign(state, { zoom: 1, pan: { x: 0, y: 0 } });
    const r = $('cadSvg').getBoundingClientRect();
    addEquipmentAt('CENTRIFUGAL_CHILLER', r.width * 0.28, r.height * 0.5);
  }

  function runTestsUI() {
    state.testResults = HYD.runBuiltInTests();
    renderInspector();
    const passCount = state.testResults.filter(x => x.pass).length;
    showToast(`驗收測試完成：${passCount}/${state.testResults.length} 通過`);
  }

  function persistState() {
    state.isDirty = snapshot() !== cleanSnap;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        scenario: state.scenario, projectName: state.projectName,
        fluidKey: state.fluidKey, diversity: state.diversity, redundancy: state.redundancy,
        routeStyle: state.routeStyle, loopFactor: state.loopFactor,
        isDirty: state.isDirty, layoutVersion: 9, modelVersion: 11, cardMode: D.VIEW.compact ? 'compact' : 'detail',
        showReturn: state.showReturn, showZones: state.showZones, labelMode: state.labelMode,
        nodes: state.nodes, pipes: state.pipes
      }));
    } catch (_) {}
  }

  function restoreState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!Array.isArray(d.nodes)) return false; // 清空後的空白畫布也要保留
      // 若使用者未曾修改過舊版簡化範本，自動升級載入新版大型工程範本
      if (d.isDirty === false && !(d.modelVersion >= 11)) return false;
      const { skippedNodes, skippedPipes, ...mig } = SCN.migrateJsonProject(d);
      Object.assign(state, mig);
      D.VIEW.compact = d.cardMode === 'compact';
      syncScenarioUI(); syncViewUI();
      cleanSnap = d.isDirty === false ? snapshot() : '';
      return true;
    } catch (err) {
      // 還原失敗時另存一份，不讓範本蓋掉使用者的圖
      console.error('HydroFlow 還原失敗', err);
      try { localStorage.setItem(STORAGE_KEY + '_backup', localStorage.getItem(STORAGE_KEY)); } catch (_) {}
      return false;
    }
  }

  // Event wiring
  $('projNameInput').addEventListener('input', e => { state.projectName = e.target.value; persistState(); });
  $('fluidSelect').addEventListener('change', e => { pushHistory(); state.fluidKey = e.target.value; recomputeAndRender(); });
  $('equipSearch').addEventListener('input', e => { state.searchQuery = e.target.value; buildPalette(); });
  $('jsonFileInput').addEventListener('change', e => {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const raw = JSON.parse(ev.target.result);
        if (!Array.isArray(raw.nodes) || !Array.isArray(raw.pipes)) throw new Error('Invalid');
        const { skippedNodes, skippedPipes, ...mig } = SCN.migrateJsonProject(raw);
        pushHistory();
        Object.assign(state, mig);
        D.VIEW.compact = raw.cardMode === 'compact';
        syncViewUI();
        state.selectedNodeIds = new Set();
        state.selectedPipeId = null;
        syncScenarioUI(); recomputeAndRender(); fitToScreen(); markClean();
        const lost = [skippedNodes && `${skippedNodes} 台無法辨識的設備`, skippedPipes && `${skippedPipes} 條端點不存在的管線`].filter(Boolean).join('、');
        showToast(`已匯入 ${mig.nodes.length} 台設備 / ${mig.pipes.length} 條管線` + (lost ? `，注意：略過 ${lost}` : ''), 9000, { label: '復原', fn: undo });
      } catch (_) { showToast('JSON 格式不正確或結構毀損'); }
    };
    reader.readAsText(file); e.target.value = '';
  });

  // Expose Public API
  global.HF = {
    state,
    switchScenario,
    setPaletteFilter: f => { state.paletteFilter = f; buildPalette(); },
    toggleCat,
    setToolMode,
    setRouteStyle,
    toggleLoopFactor,
    toggleCriticalHighlight,
    toggleFlowAnim,
    setRightTab,
    togglePane,
    toggleFileMenu,
    closeMenus: () => { setMenu('fileMenu', 'fileMenuBtn', false); setMenu('viewMenu', 'viewMenuBtn', false); },
    autoLayout,
    fitToScreen,
    zoomBy, zoomTo, loadCase, setCardMode, setLabelMode, toggleReturn, toggleZones, setLoopFilter, setSchedFilter, toggleFind, selectFindHits, insertBlock, toggleViewMenu, toggleFocus, toggleTable, selectOrphans,
    toggleCapUnit, setNodeValve, setNodeValveDp, toggleNodeValve, setBatchValve, fixAllLowAuth, applyAllSuggestedRt, syncRedundancyToPlant, openInlineSpec, closeInlineSpec,
    chainSelected, mergeSelected, splitSelected, arrayPrompt, alignSelected, insertPrompt, startLink, cancelLink,
    undo,
    redo,
    stepNodeField,
    stepPipeField,
    setPipeVal,
    selectNode: id => { state.selectedNodeIds = new Set([id]); state.selectedPipeId = null; state.rightTab = 'prop'; renderCanvas(); renderInspector(); },
    selectPipe: id => { state.selectedNodeIds = new Set(); state.selectedPipeId = id; state.rightTab = 'prop'; renderCanvas(); renderInspector(); },
    duplicateSelected,
    deleteSelected,
    clearCanvas,
    addFirstChiller,
    locateNode: id => { locate('node', id); HF.selectNode(id); },
    runTestsUI,
    exportJson: () => { EXP.exportJson(state, showToast); markClean(); },
    exportSvg: () => withFullDrawing(() => EXP.exportSvg($('cadSvg'), state, showToast)),
    exportExcel: () => EXP.exportExcel(state, showToast)
  };

  // Boot
  $('labelSeg').addEventListener('click', e => { const b = e.target.closest('[data-label]'); if (b) setLabelMode(b.dataset.label); });
  $('canvasFindClose').addEventListener('click', () => toggleFind(false));
  $('canvasFindInput').addEventListener('input', renderFindList);
  $('canvasFindInput').addEventListener('keydown', e => {
    const items = [...$('canvasFindList').querySelectorAll('.cf-item')];
    const cur = items.findIndex(x => x.classList.contains('act'));
    if (e.key === 'Escape') { toggleFind(false); return; }
    if (e.key === 'ArrowDown' && items.length) { e.preventDefault(); items.forEach((x, i) => x.classList.toggle('act', i === (cur + 1) % items.length)); items[(cur + 1) % items.length].scrollIntoView({ block: 'nearest' }); }
    if (e.key === 'ArrowUp' && items.length) { e.preventDefault(); const nx = (cur - 1 + items.length) % items.length; items.forEach((x, i) => x.classList.toggle('act', i === nx)); items[nx].scrollIntoView({ block: 'nearest' }); }
    if (e.key === 'Enter' && items.length) { const el = items[cur >= 0 ? cur : 0]; toggleFind(false); locate('node', el.dataset.nid); }
  });
  $('canvasFindList').addEventListener('click', e => {
    const el = e.target.closest('.cf-item');
    if (el) { toggleFind(false); locate('node', el.dataset.nid); }
  });
  $('miniMap').addEventListener('mousedown', e => {
    const go = ev => {
      if (!miniT) return;
      const m = $('miniMap').getScreenCTM().inverse(), p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m);
      const r = $('cadSvg').getBoundingClientRect();
      state.pan.x = r.width / 2 - p.x * state.zoom; state.pan.y = r.height / 2 - p.y * state.zoom;
      applyView();
    };
    const up = () => { window.removeEventListener('mousemove', go); window.removeEventListener('mouseup', up); };
    go(e); window.addEventListener('mousemove', go); window.addEventListener('mouseup', up);
  });
  $('cadSvg').addEventListener('dblclick', e => {
    const zPill = e.target.closest('.zone-pill');
    if (zPill) {
      const zIds = state.nodes.filter(n => String(n.zone || '').trim() === zPill.dataset.zone).map(n => n.id);
      if (zIds.length) fitTo(OPS.bounds(state, zIds));
      return;
    }
    const nEl = e.target.closest('.svg-node');
    if (nEl) { openInlineSpec('node', nEl.dataset.nodeId); return; }
    const pEl = e.target.closest('.svg-pipe-group');
    if (pEl) openInlineSpec('pipe', pEl.dataset.pipeId);
  });
  TBL.init($('tableDrawer'), { state, pushHistory, recompute: () => { state.nodes.forEach(n => { if (n.outs) OPS.tidyPorts(state, n.id); }); recomputeAndRender(); }, toast: showToast, locate, whenReleased, setValveType: applyValveType });
  window.addEventListener('resize', () => { if (state.computed) applyView(); });
  syncViewUI();
  setupCanvasEvents();
  setupInspectorDelegation();
  if (!restoreState()) {
    switchScenario('cleanroom', true);
    state.history = { past: [], future: [] };
    updateHistoryButtons();
    $('toast').classList.remove('show', 'has-act');
  } else {
    recomputeAndRender();
    fitToScreen();
  }
})(typeof window !== 'undefined' ? window : globalThis);
