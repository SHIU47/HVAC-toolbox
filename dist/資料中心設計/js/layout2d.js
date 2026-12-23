// ── 主應用程式 ─────────────────────────────────────────────────────────
// 管理：視圖切換 (平面/剖面/CFD)、2D 畫布互動、物件管理、右側屬性面板

const App = (() => {

  // ── 狀態 ──────────────────────────────────────────
  let scene    = null;   // 場景設定物件（來自 scenes.js）
  let step     = 'layout'; // 子步驟：'layout' | 'levels' | 'pipes'

  let activeTab = 't1';    // 當前主分頁：'t1' | 't2' | 't3'

  // 佈局檢查狀態
  let collidingIds  = new Set();  // 碰撞中的物件 id
  let clearanceIds  = new Set();  // 維修淨距不足的 rack id
  let clearanceOn   = false;      // 淨距檢查開關
  const CLEARANCE_MM = 1200;      // rack 正面維修淨距
  // 不參與碰撞檢查的類型（通道隔間/線架/貨櫃本來就會與設備重疊）
  // 定義於 geom.js（NON_SOLID_TYPES），validation.js 共用同一份，避免各自維護複本
  const NON_SOLID = NON_SOLID_TYPES;

  let ruleCheckResult = { doorViolations: [], pipeClashes: [], aisleViolations: [], rackGapViolations: [], warnings: [] };

  let gridOn = true;   // 格線顯示開關
  let snapOn = true;   // 格線吸附開關
  let _cutDraft = null; // 剖線工具拖曳中的暫存線段（放開後建立剖面）
  let _measure = null; // 量測工具目前的線段 { p1:{x,y}, p2:{x,y} }；純畫布用途，不存進專案檔
  let _dimDraft = null; // 尺寸標註工具拖曳中的暫存線段 { p1:{x,y}, p2:{x,y} }，放開後才轉成真正的 dim 物件
  let _dimEndpointDrag = null; // 拖曳既有 dim 物件端點時的狀態 { objId, fixed:{x,y}, which:'p1'|'p2' }
  let _hoverWorldPos = null; // 滑鼠目前世界座標，放置工具用來畫半透明 Ghost Preview

  // ── 圖層面板狀態（P2-5）：依 category 分組的顯示/鎖定開關 ──────────
  // { categoryKey: { visible, locked } }，存進專案 JSON 的 extensions.layers
  let layerState = {};
  let _panelTab = 'prop'; // 右側面板目前分頁：'prop' | 'layers'
  let _elevDisplayRef = 'SL'; // 高程顯示基準：'SL' (結構樓板) | 'FL' (高架地板完成面)
  let _showSubfloorPipes = true;
  function _isSubfloorPipe(o) {
    if (!o || o.type !== 'pipe') return false;
    if (o.routingLayer === 'subfloor') return true;
    if (typeof getRaisedFloorAt !== 'function' || !Array.isArray(o.points) || !o.points.length) return false;
    const rf = getRaisedFloorAt({ x: o.points[0].x, y: o.points[0].y, floor: o.floor }, state.objects);
    if (!rf || !(rf.heightMm > 0)) return false;
    const z0 = o.points[0].z != null ? o.points[0].z : (o.elevation ?? 2400);
    return z0 < rf.heightMm;
  }
  function _rfOffsetForElev(obj) {
    if (!obj || typeof getRaisedFloorAt !== 'function') return 0;
    const pt = (Array.isArray(obj.points) && obj.points.length) ? { x: obj.points[0].x, y: obj.points[0].y, floor: obj.floor } : obj;
    const rf = getRaisedFloorAt(pt, state.objects);
    return (rf && rf.heightMm > 0) ? rf.heightMm : 0;
  }
  function _isLayerVisible(type) {
    const cat = getObjDef(type)?.category || 'mechanical';
    return layerState[cat]?.visible !== false;
  }
  function _isLayerLocked(type) {
    const cat = getObjDef(type)?.category || 'mechanical';
    return !!layerState[cat]?.locked;
  }

  // ── 鎖定規則（V1.2 Phase 2）─────────────────────────────────────────
  // 鎖定＝可選取、可看屬性、可改非幾何屬性（標籤、kW、備註…）；
  // 位置、尺寸、角度、高度不可改，也不可刪除。物件鎖定與圖層鎖定行為一致，
  // 判斷一律走 state.js 的 isObjectLocked()。
  const LOCKED_GEOM_KEYS = new Set(['x', 'y', 'w', 'd', 'h', 'rot', 'elevation', 'points', 'preset', 'coolType', 'p1', 'p2']);
  const _lockName = o => o.label || getObjDef(o.type)?.label || o.type;

  // 被鎖定擋下的操作：在狀態列提示（不跳 toast，避免連續拖曳時洗版）
  let _lockHintTimer = null;
  function _lockHint(msg) {
    const el = document.getElementById('status-lock');
    if (!el) { Toast.show(msg, 'info'); return; }
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(_lockHintTimer);
    _lockHintTimer = setTimeout(() => el.classList.add('hidden'), 3500);
  }

  // ── 單位顯示切換（P2-6）：只影響顯示格式，內部資料一律維持 mm ──────
  let unitPref = localStorage.getItem('dctwin:unitPref') || 'm';
  function formatLength(mm) {
    // R1：100m 尺度場景下 cm 級（2 位小數）精度太吵，m 模式改顯示到小數 1 位
    return unitPref === 'mm' ? `${Math.round(mm)} mm` : `${(mm / 1000).toFixed(1)} m`;
  }
  function toggleUnit() {
    unitPref = (unitPref === 'mm') ? 'm' : 'mm';
    localStorage.setItem('dctwin:unitPref', unitPref);
    const btn = document.getElementById('unit-toggle-btn');
    if (btn) btn.textContent = unitPref;
    _buildPropPanel();
  }

  // ── 畫布狀態 ──────────────────────────────────────
  let canvas2d, ctx2d;
  let camX = 0, camY = 0, zoom = 1;  // 相機：世界座標偏移(mm)、縮放比例(px/mm)
  let BASE_ZOOM = 1;  // 適合視窗的初始縮放

  let isDragging    = false;
  let isDragObj     = false;
  let isPanning     = false;
  let isMarquee     = false;
  let _currentMouseWorldPos = { x: 0, y: 0 };
  let marqueeStart  = { x: 0, y: 0 };
  let marqueeEnd    = { x: 0, y: 0 };
  let dragStartW    = null;   // 拖移起點（世界座標 mm）
  let dragOffX = 0, dragOffY = 0;
  let hoverObjId    = null;
  let draggedContainerId = null;
  let linkedObjects = [];
  let multiMoveLinks = []; // 多選/群組連動移動：拖曳主物件時，其餘選取物件跟著位移同樣的 dx/dy
  let _draggingObjId = null; // 目前滑鼠實際按住拖曳的物件 id（不一定等於 selectedIds[0]）
  let _eventsBound  = false;  // 畫布事件只綁一次（換場景重新 init 時避免重複綁定）
  let _globalListenersBound = false; // 全局頁面縮放防呆綁定標記
  let _lastWheelTime = 0;     // 記錄最後一次滾動縮放時間，用以防呆過濾雙指抬起時產生的模擬點擊
  let _dragMutated  = false;  // 本次拖曳是否已經寫入過 History snapshot（避免每個 mousemove 都存）
  let _clipboard    = [];     // Ctrl+C/Ctrl+V 的應用內剪貼簿（深拷貝，不使用系統剪貼簿）

  // ── 管路工具狀態 ──────────────────────────────────
  let _pipeDraft = null;      // 目前正在繪制中的管路草稿 {points:[{x,y}...], pipeType, diamMm, lineWidth}
  let _pipeHoverPt = null;    // 滑鼠移動時的即時預覽節點
  let _pipeLenInput = '';     // CAD 動態長度輸入緩衝（例如 "5000"）
  let _formatBrushSrc = null; // 格式刷來源物件（V1.7 Phase 2）
  let _rfPickTargetId = null; // 點選房間／貨櫃邊框套用至高架地板（V1.9d）

  // ── 繪圖效能：RAF 節流，避免 mousemove 連續觸發重複重繪 ──
  let _rafPending = false;

  // ── 初始化 ────────────────────────────────────────
  function init(config) {
    scene = buildScene(config);
    _bindGlobalListeners();

    // 重置狀態（換場景重新 init 時，避免 demo 物件/路由與舊場景疊加）
    resetState();
    // V1.9g：檢核準則屬於專案；換專案先清空，開檔時由 loadProjectData 還原
    if (!state.extensions) state.extensions = {};
    state.extensions.layoutCriteria = null;
    // 配管準則／迴路表／AI 配管決策也屬於專案：換專案先清空（修正：原本會沿用上一個專案的設定）
    state.extensions.pipingCriteria = null;
    state.extensions.pipingLoops = [];
    state.extensions.pipingDecisions = [];
    if (typeof setLayoutCriteriaProvider === 'function') setLayoutCriteriaProvider(() => state.extensions?.layoutCriteria || null);
    step = 'layout';
    collidingIds = new Set();
    clearanceIds = new Set();
    clearanceOn  = false;
    layerState = {};
    _panelTab = 'prop';
    const unitBtn = document.getElementById('unit-toggle-btn');
    if (unitBtn) unitBtn.textContent = unitPref;

    // 初始化其他模組（必須最先做：_resizeCanvas() 內部就會呼叫 _redraw()，
    // 而 _redraw() 會呼叫 Pipes.draw2d，所以模組的 _state 參照要先建立好）
    Render3D.init(state, scene);
    if (typeof MepDraw !== 'undefined') MepDraw.resetForNewProject();

    // History：提供 snapshot 讀寫方式；換場景/開新專案時清空 undo/redo 堆疊
    History.init({
      getSnapshot: () => ({
        objects: structuredClone(state.objects),
        cut: structuredClone(state.cut),
        sections: structuredClone(state.sections || []),
        activeSectionId: state.activeSectionId ?? null,
        selectedIds: [...state.selectedIds],
        floors: structuredClone(state.floors),
        currentFloor: state.currentFloor,
      }),
      applySnapshot: (snap) => {
        state.objects = snap.objects;
        state.cut = snap.cut;
        if (snap.sections) state.sections = snap.sections;
        state.activeSectionId = snap.activeSectionId ?? null;
        if (activeTab === 't2' && typeof Section !== 'undefined') { Section.buildPanel(); Section.render(); }
        state.selectedIds = snap.selectedIds;
        if (snap.floors) state.floors = snap.floors;
        if (snap.currentFloor != null) state.currentFloor = snap.currentFloor;
        _buildPropPanel();
        _computeChecks();
        _redraw();
        if (activeTab === 't3' || document.getElementById('view-t1-split')) {
          Render3D.build();
        }
      },
    });
    History.clear();

    // 頂列場景標籤
    document.getElementById('topbar-title').textContent = scene.label;
    document.getElementById('topbar-scene').textContent = scene.viewLabel;

    // 建立左側工具列
    _buildToolbar();

    // 建立底部工具列（layout 步驟）
    _buildBottomBar();

    // 圖層 pill 高亮與實際編輯層同步
    setLayer(scene.defaultLayer);

    // 初始化 2D 畫布
    canvas2d = document.getElementById('canvas-2d');
    ctx2d    = canvas2d.getContext('2d');
    _resizeCanvas();
    window.addEventListener('resize', _resizeCanvas);

    // 計算初始縮放
    _fitScene();

    // 事件綁定
    _bindCanvasEvents();

    // 初始繪製
    _redraw();
    _buildPropPanel(); // 未選取時顯示樓層管理
    if (activeTab !== 't1') switchTab('t1'); // 新建／開啟專案一律回到平面
  }

  // ── 主分頁切換 (Layout / Section / CFD / 2D-3D Split View) ───────
  function switchTab(tabId) {
    if (tabId === 'split') tabId = 't1';
    activeTab = tabId;

    // 更新頂列 active 狀態
    ['btn-t1', 'btn-t2', 'btn-t3'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('active', id === `btn-${tabId}`);
    });

    const v1 = document.getElementById('view-t1');
    const v2 = document.getElementById('view-t2');
    const v3 = document.getElementById('view-t3');

    if (v1) {
      v1.classList.toggle('hidden', tabId !== 't1');
      v1.style.flex = '';
      v1.style.width = '';
      v1.style.borderRight = '';
    }
    if (v2) v2.classList.toggle('hidden', tabId !== 't2');
    if (v3) {
      v3.classList.toggle('hidden', tabId !== 't3');
      v3.style.flex = '';
      v3.style.width = '';
    }

    // 底部工具列只在 t1 顯示
    const bottombar = document.getElementById('bottombar');
    if (bottombar) bottombar.style.display = (tabId === 't1') ? '' : 'none';

    // 動作觸發
    if (tabId === 't1') {
      if (typeof Render3D !== 'undefined' && Render3D.pauseAnimation) {
        Render3D.pauseAnimation();
      }
      _resizeCanvas();
      _redraw();
    } else if (tabId === 't2') {
      if (typeof Render3D !== 'undefined' && Render3D.pauseAnimation) {
        Render3D.pauseAnimation();
      }
      Section.init();
    } else if (tabId === 't3') {
      const selIds = getSelectedIds();
      Render3D.build(selIds.length ? { focusIds: selIds } : undefined);
    }
  }

  // ── 子步驟切換 (Layout ↔ Levels ↔ Pipes) ──────────
  function setStep(s) {
    step = 'layout';
    _selectObj(null);
    _buildBottomBar();
    _redraw();
  }

  // ── 編輯層切換 ────────────────────────────────────
  function setLayer(l) {
    // API 保留空函式避免殘留呼叫炸掉
  }

  // ── 工具選擇 ─────────────────────────────────────
  function setTool(t) {
    state.activeEquipTypeId = null;
    state.tool = (state.tool === t) ? null : t;
    if (state.tool !== 'measure') _measure = null;
    if (state.tool !== 'dim') _dimDraft = null;
    // 離開管路/橋架/Busway 工具時清掉未完成的草稿
    if (!MepDraw.isTool(state.tool)) {
      _pipeDraft = null; _pipeHoverPt = null;
      MepDraw.cancelDraft();
    }
    MepDraw.renderOptionsBar(state.tool);
    document.querySelectorAll('.tool-btn[data-tool-action]').forEach(btn =>
      btn.classList.toggle('active', btn.dataset.toolAction === (state.tool || 'select')));
    Library.syncActive(state.tool);

    canvas2d.style.cursor = state.tool ? 'crosshair' : 'default';

    const toolLabel = state.tool === 'cut' ? '剖面線' : state.tool === 'measure' ? '量測' : state.tool === 'pipe' ? '管路' : state.tool === 'cable_tray' ? 'Cable Tray 電纜橋架' : state.tool === 'busway' ? 'Busway 匯流排' : state.tool === 'duct' ? '風管 Duct' : (getObjDef(state.tool)?.label || state.tool);
    document.getElementById('status-tool').textContent = state.tool ? `工具：${toolLabel}` : '';
    _selectObj(null);
  }

  function setEquipTypeTool(typeId) {
    const t = typeof EquipTypes !== 'undefined' ? EquipTypes.getTypeById(typeId) : null;
    if (!t) return;
    setTool(null);
    state.tool = t.category;
    state.activeEquipTypeId = t.id;
    MepDraw.renderOptionsBar(state.tool);
    document.querySelectorAll('.tool-btn[data-tool-action]').forEach(btn => btn.classList.remove('active'));
    Library.syncActive(state.tool);
    Library.render();
    canvas2d.style.cursor = 'crosshair';
    document.getElementById('status-tool').textContent = `放置型號：${t.code} ${t.name}`;
  }

  // ── 建立左側設備庫（分類 / 搜尋 / 最愛 / 最近使用 / 拖放） ─────────
  function _buildToolbar() {
    const sidebar = document.getElementById('sidebar-left');
    sidebar.innerHTML = `
      <div style="padding:6px 8px 2px;display:flex;flex-direction:column;gap:4px;">
        <button id="btn-open-equip-schedule" onclick="EquipTypes.open()"
          title="一次編輯全部設備的預設長寬高、容量與耗電，或新增自訂設備"
          style="width:100%;padding:5px 8px;background:rgba(255,255,255,0.04);color:#cbd5e1;border:1px solid rgba(255,255,255,0.12);border-radius:6px;cursor:pointer;font-size:12px;font-weight:500;display:flex;align-items:center;justify-content:center;gap:6px;">
          <i class="ph ph-sliders"></i> 設備預設規格
        </button>
      </div>
      <div class="lib-mode-row">
        <button class="tool-btn active" data-tool-action="select"
          onclick="App.setTool(null)" data-tip="選取 (S)">
          <i class="ph ph-cursor"></i>
          <span class="tool-label" data-i18n="toolbar.select">選取</span>
        </button>
        <button class="tool-btn" data-tool-action="cut"
          onclick="App.setTool('cut')" data-tip="剖面線 (C)">
          <i class="ph ph-scissors"></i>
          <span class="tool-label" data-i18n="toolbar.cut">剖面線</span>
        </button>
        <button class="tool-btn" data-tool-action="pipe"
          onclick="App.setTool('pipe')" data-tip="管線 (P) — 點擊加節點，雙擊或 Enter 完成">
          <i class="ph ph-arrows-merge"></i>
          <span class="tool-label">管線</span>
        </button>
        <button class="tool-btn" data-tool-action="cable_tray"
          onclick="App.setTool('cable_tray')" data-tip="橋架 (T) — 點擊加節點，雙擊或 Enter 完成">
          <i class="ph ph-ladder"></i>
          <span class="tool-label">橋架</span>
        </button>
        <button class="tool-btn" data-tool-action="busway"
          onclick="App.setTool('busway')" data-tip="母線 (B) — 點擊加節點，雙擊或 Enter 完成">
          <i class="ph ph-lightning"></i>
          <span class="tool-label">母線</span>
        </button>
        <button class="tool-btn" data-tool-action="duct"
          onclick="App.setTool('duct')" data-tip="風管 (D) — 點擊加節點，雙擊或 Enter 完成">
          <i class="ph ph-wind"></i>
          <span class="tool-label">風管</span>
        </button>
        <button class="tool-btn" data-tool-action="templates" onclick="Templates.open()" data-tip="快速配置範本">
          <i class="ph ph-magic-wand"></i>
          <span class="tool-label" data-i18n="toolbar.templates">範本</span>
        </button>
      </div>

      <div class="lib-search">
        <div class="lib-search-wrap">
          <i class="ph ph-magnifying-glass"></i>
          <input class="lib-search-input" id="lib-search-input" type="text"
            placeholder="搜尋設備..." oninput="Library.setSearch(this.value)">
        </div>
      </div>

      <div id="lib-list" class="lib-list"></div>

      <div class="lib-actions-row">
        <button class="tool-btn" onclick="App.toggleLockSelected()" data-tip="鎖定/解鎖選取物件 (L)">
          <i class="ph ph-lock-key"></i>
          <span class="tool-label">鎖定</span>
        </button>
        <button class="tool-btn" onclick="App.rotateSelected()" data-tip="旋轉 90° (R)">
          <i class="ph ph-arrow-clockwise"></i>
          <span class="tool-label" data-i18n="toolbar.rotate">旋轉</span>
        </button>
        <button class="tool-btn" onclick="App.deleteSelected()" data-tip="刪除 (Del)">
          <i class="ph ph-trash"></i>
          <span class="tool-label" data-i18n="toolbar.delete">刪除</span>
        </button>
      </div>
    `;

    Library.render();
    I18n.applyToDom();
  }

  // ── 建立平面佈局步驟的底部工具列 ─────────────────────
  function _buildBottomBar() {
    const bar = document.getElementById('bottombar');
    
    bar.innerHTML = `
      <button class="bottom-btn ${clearanceOn ? 'active' : ''}" id="btn-clearance" onclick="App.toggleClearance()"
        title="檢查 rack 正面 ${CLEARANCE_MM}mm 維修淨距">
        <i class="ph ph-arrows-out-line-horizontal"></i> 淨距檢查
      </button>
      <button class="bottom-btn" onclick="App.showRuleWarnings()" title="佈局規則檢查（門淨空/管路衝突/通道寬度/機架間距）">
        <i class="ph ph-warning"></i> 規則檢查<span id="rule-warn-badge" style="margin-left:4px;color:#e0b97f;font-weight:800;"></span>
      </button>
      <div class="bottom-divider"></div>
      <button class="bottom-btn" onclick="App.fitScene()">
        <i class="ph ph-frame-corners"></i> 自動縮放
      </button>
      <button class="bottom-btn" onclick="App.zoomToSelection()" title="縮放到選取的物件（Z）">
        <i class="ph ph-magnifying-glass-plus"></i> 縮放到選取
      </button>
      <button class="bottom-btn" onclick="App.clearAll()">
        <i class="ph ph-trash"></i> 清除全部
      </button>
      <div class="bottom-divider"></div>
      <button class="bottom-btn ${gridOn ? 'active' : ''}" id="btn-grid" onclick="App.toggleGrid()" title="顯示/隱藏格線">
        <i class="ph ph-grid-four"></i> 格線
      </button>
      <button class="bottom-btn ${snapOn ? 'active' : ''}" id="btn-snap" onclick="App.toggleSnap()" title="開關格線吸附">
        <i class="ph ph-magnet-straight"></i> 吸附
      </button>
      <button class="bottom-btn" id="btn-measure" data-tool-action="measure" onclick="App.setTool('measure')" title="量測工具">
        <i class="ph ph-ruler"></i> 量測
      </button>
      <div class="bottom-divider"></div>
      <button class="bottom-btn" onclick="Export.open()" style="color:#4fa3cb;" title="匯出 PNG/PDF/BOM/Layout Summary">
        <i class="ph ph-export"></i> 匯出報表
      </button>
      <div class="flex-1"></div>
      <span id="status-metrics" class="text-[11px] text-slate-500 font-mono pr-3"></span>
      <button class="bottom-btn" onclick="Sim.open()" style="color:#a78bfa;">
        <i class="ph ph-calculator"></i> 工程估算
      </button>
      <span id="status-obj-count" class="text-[11px] text-slate-500 font-mono pl-2 pr-2"></span>
    `;
  }

  // ── 畫布 resize ──────────────────────────────────
  function _resizeCanvas() {
    if (!canvas2d) return;
    const parent = canvas2d.parentElement;
    const oldW = canvas2d.width;
    const oldH = canvas2d.height;
    const newW = parent.clientWidth;
    const newH = parent.clientHeight - 26; // 減去狀態列

    if (oldW && oldH) {
      camX += (newW - oldW) / 2;
      camY += (newH - oldH) / 2;
    }

    canvas2d.width  = newW;
    canvas2d.height = newH;
    _redraw();
  }

  // ── 場景自動縮放填滿畫布 ──────────────────────────
  function _fitScene() {
    const margin = 40; // px
    const cw = canvas2d.width - margin * 2;
    const ch = canvas2d.height - margin * 2;
    const sx = cw / scene.lengthMm;
    const sy = ch / scene.widthMm;
    BASE_ZOOM = Math.min(sx, sy);
    zoom = BASE_ZOOM;
    camX = (canvas2d.width  - scene.lengthMm * zoom) / 2;
    camY = (canvas2d.height - scene.widthMm  * zoom) / 2;
    document.getElementById('status-zoom').textContent =
      `縮放: ${Math.round(zoom / BASE_ZOOM * 100)}%`;
  }

  function fitScene() { _fitScene(); _redraw(); }

  // 縮放到選取範圍（沒選就縮放全場）；管線用節點算範圍（V1.3）
  function zoomToSelection() {
    const objs = getSelectedIds().map(findObject).filter(Boolean);
    if (!objs.length) { fitScene(); return; }
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    objs.forEach(o => {
      if (o.type === 'pipe' && Array.isArray(o.points)) {
        o.points.forEach(p => { x1 = Math.min(x1, p.x); x2 = Math.max(x2, p.x); y1 = Math.min(y1, p.y); y2 = Math.max(y2, p.y); });
      } else {
        const b = _effAABB(o);
        x1 = Math.min(x1, b.x1); x2 = Math.max(x2, b.x2); y1 = Math.min(y1, b.y1); y2 = Math.max(y2, b.y2);
      }
    });
    const margin = 60;
    const w = Math.max(1000, x2 - x1), h = Math.max(1000, y2 - y1);
    zoom = Math.min((canvas2d.width - margin * 2) / w, (canvas2d.height - margin * 2) / h);
    camX = canvas2d.width / 2 - ((x1 + x2) / 2) * zoom;
    camY = canvas2d.height / 2 - ((y1 + y2) / 2) * zoom;
    document.getElementById('status-zoom').textContent = `縮放: ${Math.round(zoom / BASE_ZOOM * 100)}%`;
    _redraw();
  }

  // ── 專案縮圖（給 Recent Projects 清單用） ──────────
  // 直接把目前 2D 畫布縮小畫到一個離屏 canvas，避免整張全解析度畫布存進 localStorage。
  // 依「目前樓層的設備範圍」重畫一張示意縮圖（不是畫布截圖，避免空白太多、設備小到看不見）。
  // 只畫外框＋分類色，固定 320×200 JPEG（約 5–10 KB）。
  function getThumbnail(W = 320, H = 200) {
    const off = document.createElement('canvas');
    off.width = W; off.height = H;
    const c = off.getContext('2d');
    c.fillStyle = '#121314';
    c.fillRect(0, 0, W, H);
    const cur = String(state.currentFloor);
    const objs = state.objects.filter(o => o.type !== 'dim' && o.type !== 'note' &&
      (o.floor == null || String(o.floor) === cur));
    // 範圍：有設備就用設備外框（含 10% 邊界），沒有就用整個場地
    let x1 = 0, y1 = 0, x2 = scene?.lengthMm || 1, y2 = scene?.widthMm || 1;
    const solid = objs.filter(o => o.type !== 'room' && o.type !== 'zone' && o.type !== 'pipe');
    if (solid.length) {
      const bs = solid.map(_effAABB);
      x1 = Math.min(...bs.map(q => q.x1)); y1 = Math.min(...bs.map(q => q.y1));
      x2 = Math.max(...bs.map(q => q.x2)); y2 = Math.max(...bs.map(q => q.y2));
      const pad = Math.max(x2 - x1, y2 - y1) * 0.1 + 1000;
      x1 -= pad; y1 -= pad; x2 += pad; y2 += pad;
    }
    const k = Math.min(W / (x2 - x1), H / (y2 - y1));
    const ox = (W - (x2 - x1) * k) / 2 - x1 * k, oy = (H - (y2 - y1) * k) / 2 - y1 * k;
    // 淡格線
    c.strokeStyle = 'rgba(255,255,255,0.05)'; c.lineWidth = 1;
    const step = 3000 * k;
    if (step > 6) {
      c.beginPath();
      for (let x = (ox % step); x < W; x += step) { c.moveTo(x, 0); c.lineTo(x, H); }
      for (let y = (oy % step); y < H; y += step) { c.moveTo(0, y); c.lineTo(W, y); }
      c.stroke();
    }
    objs.forEach(o => {
      if (o.type === 'pipe' && Array.isArray(o.points)) {
        c.strokeStyle = '#4fa3cb'; c.lineWidth = 1.5;
        c.beginPath();
        o.points.forEach((p, i) => (i ? c.lineTo : c.moveTo).call(c, ox + p.x * k, oy + p.y * k));
        c.stroke();
        return;
      }
      const col = (typeof Symbols !== 'undefined' && Symbols.has(o.type)) ? Symbols.colorOf(o.type) : (getObjDef(o.type)?.color || '#8c8c8c');
      c.save();
      c.translate(ox + o.x * k, oy + o.y * k);
      if (o.rot) c.rotate(o.rot * Math.PI / 180);
      const w = Math.max(1.5, (o.w || 0) * k), d = Math.max(1.5, (o.d || 0) * k);
      c.globalAlpha = (o.type === 'room' || o.type === 'zone' || o.type.startsWith('container')) ? 0.12 : 0.35;
      c.fillStyle = col; c.fillRect(-w / 2, -d / 2, w, d);
      c.globalAlpha = 0.9; c.strokeStyle = col; c.lineWidth = 1;
      c.strokeRect(-w / 2, -d / 2, w, d);
      c.restore();
    });
    return off.toDataURL('image/jpeg', 0.8);
  }

  // ── 世界 ↔ 螢幕座標轉換 ──────────────────────────
  function worldToScreen(xMm, yMm) {
    return { x: camX + xMm * zoom, y: camY + yMm * zoom };
  }
  function screenToWorld(px, py) {
    return { x: (px - camX) / zoom, y: (py - camY) / zoom };
  }

  // ── 吸附到格線 ────────────────────────────────────
  function snapToGrid(mm) {
    if (!snapOn) return mm;
    return Math.round(mm / TILE) * TILE;
  }
  function snapCenter(xMm, yMm, w, d, currentObjId = null, currentType = null) {
    const halfW = w / 2, halfD = d / 2;
    const isContainerType = (currentType === 'container20' || currentType === 'container40');
    let snappedX, snappedY;

    if (!isContainerType) {
      // 搜尋中心點是否在某個貨櫃內
      const container = state.objects.find(c => 
        (c.type === 'container20' || c.type === 'container40') &&
        !sameId(c.id, currentObjId) &&
        (xMm >= _effAABB(c).x1 && xMm <= _effAABB(c).x2 && yMm >= _effAABB(c).y1 && yMm <= _effAABB(c).y2)
      );

      if (container) {
        const cBox = _effAABB(container);
        const relX = (xMm - halfW) - cBox.x1;
        const relY = (yMm - halfD) - cBox.y1;
        const snappedRelX = snapOn ? Math.round(relX / TILE) * TILE : relX;
        const snappedRelY = snapOn ? Math.round(relY / TILE) * TILE : relY;
        snappedX = cBox.x1 + snappedRelX + halfW;
        snappedY = cBox.y1 + snappedRelY + halfD;
        return { x: snappedX, y: snappedY };
      }
    }

    snappedX = snapToGrid(xMm - halfW) + halfW;
    snappedY = snapToGrid(yMm - halfD) + halfD;
    return { x: snappedX, y: snappedY };
  }

  // ── R2-2：door 拖曳吸附到房間牆線 ───────────────────
  // 靠近某段牆（垂直距離 < SNAP_DIST，且沿牆方向落在牆段跨度 ± SPAN_MARGIN
  // 內，避免吸到牆的無限延伸線）時，把門吸到牆的中心線上並對齊牆向
  // （水平牆 rot=0，垂直牆 rot=90）。找不到夠近的牆就回傳 null，呼叫端
  // 退回一般的 snapCenter 格線吸附。
  const DOOR_WALL_SNAP_DIST = 800;
  const DOOR_WALL_SPAN_MARGIN = 1000;
  function _defaultPipeElevation(pipeType) {
    return typeof MepDraw !== 'undefined' ? MepDraw.defaultPipeElevation(pipeType) : 2400;
  }

  // 管線／母線附件（閥件 → 管線、插接箱 → Busway）最近線段吸附共用函式
  function _snapInlineAccessory(type, wx, wy, maxDistMm = 1500) {
    const targetType = type === 'valve' ? 'pipe' : type === 'busway_tap' ? 'busway' : null;
    if (!targetType) return null;
    let bestDist = maxDistMm, best = null;
    const curFl = String(state.currentFloor ?? state.floors[0]?.id ?? 0);
    state.objects.forEach(t => {
      if (t.type !== targetType || !Array.isArray(t.points) || t.points.length < 2) return;
      const tFl = t.floor != null ? String(t.floor) : String(state.floors[0]?.id ?? 0);
      if (tFl !== curFl) return;
      for (let s = 0; s < t.points.length - 1; s++) {
        const p1 = t.points[s], p2 = t.points[s + 1];
        const dx = p2.x - p1.x, dy = p2.y - p1.y, len2 = dx * dx + dy * dy;
        if (len2 < 1) continue;
        const u = Math.max(0, Math.min(1, ((wx - p1.x) * dx + (wy - p1.y) * dy) / len2));
        const nx = p1.x + u * dx, ny = p1.y + u * dy;
        const dist = Math.hypot(wx - nx, wy - ny);
        if (dist < bestDist) {
          bestDist = dist;
          best = {
            x: Math.round(nx),
            y: Math.round(ny),
            rot: ((Math.round(Math.atan2(dy, dx) * 180 / Math.PI) % 360) + 360) % 360,
            segIdx: s,
            u,
            elevAt: typeof lineElevAt === 'function' ? lineElevAt(t, s, u) : t.elevation,
            target: t
          };
        }
      }
    });
    return best;
  }

  function _snapDoorToWall(xMm, yMm) {
    const rooms = state.objects.filter(o => o.type === 'room');
    let best = null;
    rooms.forEach(room => {
      roomWallSegments(room).forEach(seg => {
        const horizontal = (seg.side === 'top' || seg.side === 'bottom');
        const centerline = horizontal ? (seg.y1 + seg.y2) / 2 : (seg.x1 + seg.x2) / 2;
        const dist = horizontal ? Math.abs(yMm - centerline) : Math.abs(xMm - centerline);
        if (dist > DOOR_WALL_SNAP_DIST) return;
        const along = horizontal ? xMm : yMm;
        const spanMin = horizontal ? seg.x1 : seg.y1, spanMax = horizontal ? seg.x2 : seg.y2;
        if (along < spanMin - DOOR_WALL_SPAN_MARGIN || along > spanMax + DOOR_WALL_SPAN_MARGIN) return;
        const alongClamped = Math.max(spanMin, Math.min(spanMax, along));
        if (!best || dist < best.dist) {
          best = {
            dist,
            x: horizontal ? alongClamped : centerline,
            y: horizontal ? centerline : alongClamped,
            rot: horizontal ? 0 : 90,
          };
        }
      });
    });
    return best;
  }

  // ── 取得實時計算指標 ────────────────────────────────
  // 實際計算集中在 metrics.js（HUD 與工程估算 Modal 共用同一份公式）
  function getMetrics() {
    return computeMetrics(state.objects);
  }

  // ── 重繪 ──────────────────────────────────────────
  // 繪製順序（陣列索引小 = 先畫 = 底層；索引大 = 後畫 = 最上層）：
  // 0: room / zone（背景面積最大，永遠在最底層，讓設備可被點擊）
  // 1: 貨櫃（container20 / container40）
  // 2: 其他所有設備（rack, crac, cdu … ）
  // 3: 通道隔間 hot_contain（需要疊在設備上才看得清楚）
  // 4: 標註 dim / note（永遠在最上層）
  const SORT_PRIORITY = {
    room: 0, zone: 0, raised_floor: 0,
    container20: 1, container40: 1, perf_tile: 1, ramp: 1, step: 1,
    hot_contain: 3,
    dim: 4, note: 4,
  };
  function _objSortPriority(o) {
    return SORT_PRIORITY[o.type] ?? 2; // 未列出的一律歸類到 2（設備層）
  }
  function _sortObjects() {
    state.objects.sort((a, b) => _objSortPriority(a) - _objSortPriority(b));
  }

  function _redraw() {
    if (!ctx2d || !scene) return;
    syncPipeRefs(); // 接在設備上的管線端點跟著設備走（V1.3）
    if (_rafPending) return;          // 本幀已排定，不重複排
    _rafPending = true;
    requestAnimationFrame(() => {
      _rafPending = false;
      _doRedraw();
    });
  }

  function _doRedraw() {
    if (!ctx2d || !scene) return;
    // 管路/橋架/Busway 繪製模式跳過排序 + 碰撞計算，大幅降低 mousemove 延遲
    const inPipeDraw = (state.tool === 'pipe' || state.tool === 'cable_tray' || state.tool === 'busway' || state.tool === 'duct');
    if (!inPipeDraw) _sortObjects();
    // 用 style.display 直接切換，而不是 class：這個元素本身就帶了 inline display，
    // inline style 的優先權永遠贏過 class（包含 Tailwind 的 .hidden），toggle class 沒有效果。
    // 選了放置工具就先隱藏卡片，否則卡片會擋在畫布正中央，使用者點一下想放第一個設備
    // 卻點到卡片本身（Templates.open()/AILayout.open()），而不是真的把物件放到畫布上。
    const hasDxf = typeof DxfImport !== 'undefined' && DxfImport.getData && !!DxfImport.getData();
    const hasIfc = typeof IfcImport !== 'undefined' && IfcImport.getData && !!IfcImport.getData();
    const emptyOverlay = document.getElementById('empty-state-overlay');
    if (emptyOverlay) emptyOverlay.style.display = (state.objects.length > 0 || state.tool || hasDxf || hasIfc) ? 'none' : 'flex';
    const topScene = document.getElementById('topbar-scene');
    if (topScene && scene.lengthMm && scene.widthMm) {
      const fmtM = mm => (mm / 1000).toFixed(1).replace(/\.0$/, '');
      const lbl = `${fmtM(scene.lengthMm)}m × ${fmtM(scene.widthMm)}m`;
      if (topScene.textContent !== lbl) {
        scene.viewLabel = lbl;
        topScene.textContent = lbl;
      }
    }
    const panelScene = document.getElementById('panel-scene-size');
    if (panelScene && scene.lengthMm && scene.widthMm) {
      const pLbl = `${(scene.lengthMm / 1000).toFixed(1)} × ${(scene.widthMm / 1000).toFixed(1)} m`;
      if (panelScene.textContent !== pLbl) panelScene.textContent = pLbl;
    }
    const W = canvas2d.width, H = canvas2d.height;
    ctx2d.clearRect(0, 0, W, H);

    ctx2d.save();

    // 背景
    ctx2d.fillStyle = '#121314';
    ctx2d.fillRect(0, 0, W, H);

    // 格線
    _drawGrid();

    // 邊界
    _drawSceneBoundary();

    // 佈局檢查（碰撞 / 淨距）：管路繪製時跳過，避免每次 mousemove 都重算
    if (!inPipeDraw) _computeChecks();

    ctx2d.save();
    ctx2d.translate(camX, camY);

    // 樓下底圖（Underlay 幽靈模式）：若當前不是最低樓層且 underlay 開啟，淡色繪製樓下一層的物件
    if (state.underlay !== false) {
      _drawUnderlayFloor(ctx2d, zoom);
    }

    // DXF / IFC 2D 參考底圖（繪製於物件最底層）
    if (typeof DxfImport !== 'undefined') {
      DxfImport.draw(ctx2d, zoom);
    }
    if (typeof IfcImport !== 'undefined') {
      IfcImport.draw2d(ctx2d, zoom);
    }

    // 繪製所有物件（隱藏圖層跳過不畫；只顯示目前樓層的物件）
    state.objects.forEach(o => {
      if (!_isLayerVisible(o.type)) return;
      const onCurrentFloor = (o.floor == null) || (String(o.floor) === String(state.currentFloor));
      if (!onCurrentFloor) return;
      if (o.type === 'pipe' || o.type === 'cable_tray' || o.type === 'busway' || o.type === 'duct') return; // 折線管路、電纜橋架、Busway 與風管由下方的特殊繪製處理

      const isSel   = isSelected(o.id);
      const isHover = (sameId(o.id, hoverObjId) && !isSel);
      drawObject(ctx2d, o, zoom, isSel, isHover);
      if (typeof Nozzles !== 'undefined') {
        const nozs = Nozzles.getEffectiveNozzles(o);
        if (nozs.length) {
          const rPx = Math.max(3, Math.min(6, 55 * zoom));
          nozs.forEach(nz => {
            const p = Nozzles.nozzleWorldPos(o, nz);
            const { x: sx, y: sy } = worldToScreen(p.x, p.y);
            ctx2d.save();
            ctx2d.beginPath();
            ctx2d.arc(sx, sy, rPx, 0, Math.PI * 2);
            ctx2d.fillStyle = nz.flowDir === 'in' ? '#38bdf8' : (nz.flowDir === 'out' ? '#f87171' : '#fbbf24');
            ctx2d.fill();
            ctx2d.lineWidth = 1.2;
            ctx2d.strokeStyle = '#0f172a';
            ctx2d.stroke();
            if (p.dirX || p.dirY) {
              ctx2d.beginPath();
              ctx2d.moveTo(sx, sy);
              ctx2d.lineTo(sx + p.dirX * (rPx + 5), sy + p.dirY * (rPx + 5));
              ctx2d.strokeStyle = ctx2d.fillStyle;
              ctx2d.lineWidth = 1.6;
              ctx2d.stroke();
            }
            ctx2d.restore();
          });
        }
      }
    });

    // ── 管路繪製（折線多段，不走 drawObject） ───────────
    const PIPE_COLORS = {
      chws: '#4fa3cb', chwr: '#ef8773', cdws: '#34d399', cdwr: '#e0b97f',
      tcs_s: '#06b6d4', tcs_r: '#f43f5e',
      htfw_s: '#fb923c', htfw_r: '#f97316',
      mtfw_s: '#60a5fa', mtfw_r: '#3b82f6',
      cable: '#a78bfa', power: '#e0b97f', gas: '#86efac', other: '#cccccc',
    };
    const _elevBounds = (typeof ElevEdit !== 'undefined') ? ElevEdit.getFloorElevBounds(state.objects.filter(o => o.floor == null || String(o.floor) === String(state.currentFloor))) : { min: 2000, max: 3500 };
    const _useElevColor = (typeof ElevEdit !== 'undefined') && ElevEdit.getViewState().colorByElev;
    state.objects.forEach(o => {
      if (o.type !== 'pipe') return;
      if (!_isLayerVisible(o.type)) return;
      if (typeof MepDraw !== 'undefined' && !MepDraw.isSystemVisible(o)) return;
      const onCurrentFloor = (o.floor == null) || (String(o.floor) === String(state.currentFloor));
      if (!onCurrentFloor) return;
      if (!Array.isArray(o.points) || o.points.length < 2) return;
      const isSubfloor = _isSubfloorPipe(o);
      if (isSubfloor && !_showSubfloorPipes) return;

      const isSel = isSelected(o.id);
      const isHov = sameId(o.id, hoverObjId) && !isSel;
      const inRange = (typeof ElevEdit === 'undefined') || ElevEdit.isInViewRange(o);
      const startZ = typeof lineElevRange === 'function' ? lineElevRange(o).start : (o.elevation ?? 2400);
      const color = _useElevColor ? ElevEdit.elevColor(startZ, _elevBounds.min, _elevBounds.max) : (PIPE_COLORS[o.pipeType] || '#22d3ee');
      const lw = (o.lineWidth || 3) * (isSel ? 1.6 : isHov ? 1.3 : 1);
      const diamPx = (o.diamMm || 100) * zoom;

      ctx2d.save();
      if (!inRange) ctx2d.globalAlpha = 0.15;
      ctx2d.lineJoin = 'round';
      ctx2d.lineCap = 'round';
      const tracePipe = () => {
        ctx2d.beginPath();
        ctx2d.moveTo(o.points[0].x * zoom, o.points[0].y * zoom);
        for (let i = 1; i < o.points.length; i++) {
          ctx2d.lineTo(o.points[i].x * zoom, o.points[i].y * zoom);
        }
      };

      if (diamPx >= 4) {
        // 雙線實徑顯示（外管壁＋內填＋中心線；地板下管線改虛線）
        ctx2d.strokeStyle = isSel ? '#ffffff' : color;
        ctx2d.lineWidth = diamPx;
        if (isSubfloor) ctx2d.setLineDash([8, 6]);
        tracePipe();
        ctx2d.stroke();
        ctx2d.setLineDash([]);

        ctx2d.strokeStyle = '#181a1c';
        ctx2d.lineWidth = Math.max(1.5, diamPx - 2.4);
        tracePipe();
        ctx2d.stroke();

        ctx2d.strokeStyle = isSel ? '#ffffff' : color;
        ctx2d.globalAlpha = 0.65;
        ctx2d.lineWidth = 1;
        ctx2d.setLineDash(isSel ? [8, 4] : [6, 4]);
        tracePipe();
        ctx2d.stroke();
        ctx2d.setLineDash([]);
        ctx2d.globalAlpha = 1;
      } else {
        ctx2d.strokeStyle = isSel ? '#ffffff' : color;
        ctx2d.lineWidth = Math.max(2, lw);
        if (isSel || isSubfloor) ctx2d.setLineDash([8, 5]);
        tracePipe();
        ctx2d.stroke();
        ctx2d.setLineDash([]);
      }

      // 節點圓點與升降符號
      ctx2d.fillStyle = isSel ? '#ffffff' : color;
      o.points.forEach(p => {
        const px = p.x * zoom, py = p.y * zoom;
        ctx2d.beginPath();
        ctx2d.arc(px, py, Math.max(2.5, lw * 0.8), 0, Math.PI * 2);
        ctx2d.fill();
      });

      // 標籤（短段顯示中點；長段超過 180px 沿線重複）
      if (zoom > 0.3) {
        const er = typeof lineElevRange === 'function' ? lineElevRange(o) : { start: o.elevation ?? 2400, min: o.elevation ?? 2400, max: o.elevation ?? 2400, hasRiser: false };
        const elevM = er.hasRiser
          ? `${(er.min / 1000).toFixed(2)}~${(er.max / 1000).toFixed(2)}`
          : (er.start / 1000).toFixed(2);
        const tag = `${o.label || ''} Ø${o.diamMm} ▽${elevM}m`;
        ctx2d.save();
        ctx2d.font = 'bold 11px sans-serif';
        ctx2d.textAlign = 'center'; ctx2d.textBaseline = 'bottom';
        const tw = ctx2d.measureText(tag).width;
        const drawTagAt = (sx, sy) => {
          ctx2d.fillStyle = 'rgba(25,26,27,0.85)';
          ctx2d.fillRect(sx - tw / 2 - 3, sy - 16, tw + 6, 14);
          ctx2d.fillStyle = color;
          ctx2d.fillText(tag, sx, sy - 2);
        };
        let drawnAny = false;
        for (let i = 0; i < o.points.length - 1; i++) {
          const a = o.points[i], b = o.points[i + 1];
          const segPx = Math.hypot((b.x - a.x) * zoom, (b.y - a.y) * zoom);
          if (segPx > 180) {
            const count = Math.max(1, Math.floor(segPx / 240));
            for (let k = 1; k <= count; k++) {
              const t = k / (count + 1);
              drawTagAt((a.x + (b.x - a.x) * t) * zoom, (a.y + (b.y - a.y) * t) * zoom);
              drawnAny = true;
            }
          }
        }
        if (!drawnAny) {
          drawTagAt((o.points[0].x + o.points[1].x) / 2 * zoom, (o.points[0].y + o.points[1].y) / 2 * zoom);
        }
        ctx2d.restore();
      }
      ctx2d.restore();
    });

    // ── Cable Tray / Busway / Duct 繪製（實寬雙邊線 + 轉彎斜接 + 梯檔／母線／風管中線） ───
    const TRAY_COLORS = { power: '#f97316', elv: '#06b6d4', fiber: '#eab308' };
    const BUS_COLORS  = { feed_a: '#eab308', feed_b: '#3b82f6', power: '#f97316' };
    const DUCT_COLORS = { supply: '#38bdf8', return: '#818cf8', exhaust: '#f472b6', fresh: '#4ade80' };
    state.objects.forEach(o => {
      if (o.type !== 'cable_tray' && o.type !== 'busway' && o.type !== 'duct') return;
      if (!_isLayerVisible(o.type)) return;
      if (typeof MepDraw !== 'undefined' && !MepDraw.isSystemVisible(o)) return;
      const onCurrentFloor = (o.floor == null) || (String(o.floor) === String(state.currentFloor));
      if (!onCurrentFloor) return;
      if (!Array.isArray(o.points) || o.points.length < 2) return;
      const isSubfloor = _isSubfloorPipe(o);
      if (isSubfloor && !_showSubfloorPipes) return;

      const isBus = o.type === 'busway';
      const isDuct = o.type === 'duct';
      const isSel = isSelected(o.id);
      const isHov = sameId(o.id, hoverObjId) && !isSel;
      const inRange = (typeof ElevEdit === 'undefined') || ElevEdit.isInViewRange(o);
      const startZ = typeof lineElevRange === 'function' ? lineElevRange(o).start : (o.elevation ?? 2700);
      const baseColor = isDuct ? (DUCT_COLORS[o.ductSystem] || '#38bdf8') : isBus ? (BUS_COLORS[o.busSystem] || '#eab308') : (TRAY_COLORS[o.traySystem] || '#f97316');
      const color = _useElevColor ? ElevEdit.elevColor(startZ, _elevBounds.min, _elevBounds.max) : baseColor;
      const ductW = isDuct ? (o.shape === 'round' ? (o.diamMm || 400) : (o.widthMm || 800)) : 0;
      const halfW = ((isDuct ? ductW : (o.widthMm || (isBus ? 200 : 600))) / 2) * zoom;

      ctx2d.save();
      if (!inRange) ctx2d.globalAlpha = 0.15;
      // 1. 計算含轉彎斜接 (Miter Elbow) 的左右邊界點群（忽略同 XY 的垂直立管重複節點，避免 2D 變形）
      const pts2d = [];
      for (const p of o.points) {
        const prev = pts2d[pts2d.length - 1];
        if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) >= 1) pts2d.push(p);
      }
      if (pts2d.length < 2) { ctx2d.restore(); return; }
      const leftPts = [], rightPts = [];
      const nPts = pts2d.length;
      for (let i = 0; i < nPts; i++) {
        const p = pts2d[i];
        const px = p.x * zoom, py = p.y * zoom;
        if (i === 0) {
          const b = pts2d[1];
          const dx = b.x - p.x, dy = b.y - p.y, len = Math.hypot(dx, dy) || 1;
          const nx = (-dy / len) * halfW, ny = (dx / len) * halfW;
          leftPts.push({ x: px + nx, y: py + ny });
          rightPts.push({ x: px - nx, y: py - ny });
        } else if (i === nPts - 1) {
          const a = pts2d[i - 1];
          const dx = p.x - a.x, dy = p.y - a.y, len = Math.hypot(dx, dy) || 1;
          const nx = (-dy / len) * halfW, ny = (dx / len) * halfW;
          leftPts.push({ x: px + nx, y: py + ny });
          rightPts.push({ x: px - nx, y: py - ny });
        } else {
          const a = pts2d[i - 1], b = pts2d[i + 1];
          const d1x = p.x - a.x, d1y = p.y - a.y, l1 = Math.hypot(d1x, d1y) || 1;
          const d2x = b.x - p.x, d2y = b.y - p.y, l2 = Math.hypot(d2x, d2y) || 1;
          const n1x = -d1y / l1, n1y = d1x / l1;
          const n2x = -d2y / l2, n2y = d2x / l2;
          let mx = n1x + n2x, my = n1y + n2y;
          const ml = Math.hypot(mx, my);
          if (ml < 1e-4) {
            leftPts.push({ x: px + n1x * halfW, y: py + n1y * halfW });
            rightPts.push({ x: px - n1x * halfW, y: py - n1y * halfW });
          } else {
            mx /= ml; my /= ml;
            const dot = Math.max(0.25, mx * n1x + my * n1y);
            const miter = Math.min(halfW * 2.5, halfW / dot);
            leftPts.push({ x: px + mx * miter, y: py + my * miter });
            rightPts.push({ x: px - mx * miter, y: py - my * miter });
          }
        }
      }

      // 2. 橋架連續實體外框填充（含彎頭斜接）
      ctx2d.fillStyle = color;
      ctx2d.globalAlpha = isSel ? 0.32 : isHov ? 0.25 : 0.16;
      ctx2d.beginPath();
      ctx2d.moveTo(leftPts[0].x, leftPts[0].y);
      for (let i = 1; i < leftPts.length; i++) ctx2d.lineTo(leftPts[i].x, leftPts[i].y);
      for (let i = rightPts.length - 1; i >= 0; i--) ctx2d.lineTo(rightPts[i].x, rightPts[i].y);
      ctx2d.closePath();
      ctx2d.fill();

      // 3. 雙側連續邊線 + 轉彎部件斜接縫線 + 梯檔橫桿
      ctx2d.globalAlpha = isSel ? 1.0 : 0.85;
      ctx2d.strokeStyle = isSel ? '#ffffff' : color;
      ctx2d.lineWidth = isSel ? 2.2 : 1.4;
      ctx2d.beginPath();
      ctx2d.moveTo(leftPts[0].x, leftPts[0].y);
      for (let i = 1; i < leftPts.length; i++) ctx2d.lineTo(leftPts[i].x, leftPts[i].y);
      ctx2d.moveTo(rightPts[0].x, rightPts[0].y);
      for (let i = 1; i < rightPts.length; i++) ctx2d.lineTo(rightPts[i].x, rightPts[i].y);
      // 轉彎節點處畫出水平彎頭接縫斜線
      for (let i = 1; i < nPts - 1; i++) {
        ctx2d.moveTo(leftPts[i].x, leftPts[i].y);
        ctx2d.lineTo(rightPts[i].x, rightPts[i].y);
      }
      ctx2d.stroke();

      // 梯型/網格橫檔 (每 300mm 一根) 或 Busway 中心導電母線標示 或 風管虛線中心線
      if (isDuct) {
        ctx2d.save();
        ctx2d.globalAlpha = 0.6;
        ctx2d.strokeStyle = color;
        ctx2d.lineWidth = 1;
        ctx2d.setLineDash([8, 5]);
        ctx2d.beginPath();
        o.points.forEach((p, idx) => {
          if (idx === 0) ctx2d.moveTo(p.x * zoom, p.y * zoom);
          else ctx2d.lineTo(p.x * zoom, p.y * zoom);
        });
        ctx2d.stroke();
        ctx2d.setLineDash([]);
        ctx2d.restore();
      } else if (isBus) {
        ctx2d.save();
        ctx2d.globalAlpha = isSel ? 0.95 : 0.75;
        ctx2d.strokeStyle = '#fef08a';
        ctx2d.lineWidth = Math.max(1, halfW * 0.25);
        ctx2d.beginPath();
        o.points.forEach((p, idx) => {
          if (idx === 0) ctx2d.moveTo(p.x * zoom, p.y * zoom);
          else ctx2d.lineTo(p.x * zoom, p.y * zoom);
        });
        ctx2d.stroke();
        ctx2d.restore();
      } else if (o.trayType !== 'solid') {
        ctx2d.save();
        ctx2d.globalAlpha = isSel ? 0.85 : 0.55;
        ctx2d.lineWidth = 1;
        for (let i = 0; i < nPts - 1; i++) {
          const a = pts2d[i], b = pts2d[i + 1];
          const ax = a.x * zoom, ay = a.y * zoom;
          const bx = b.x * zoom, by = b.y * zoom;
          const dx = bx - ax, dy = by - ay;
          const len = Math.hypot(dx, dy);
          if (len < 1) continue;
          const nx = (-dy / len) * halfW, ny = (dx / len) * halfW;
          const stepPx = Math.max(8, 300 * zoom);
          const count = Math.floor(len / stepPx);
          for (let k = 1; k < count; k++) {
            const t = k / count;
            if (i > 0 && t * len < halfW * 1.1) continue;
            if (i < nPts - 2 && (1 - t) * len < halfW * 1.1) continue;
            const px = ax + dx * t, py = ay + dy * t;
            ctx2d.beginPath();
            ctx2d.moveTo(px + nx, py + ny);
            ctx2d.lineTo(px - nx, py - ny);
            ctx2d.stroke();
          }
        }
        ctx2d.restore();
      }

      // 3. 標籤（顯示在第一段中點）
      if (zoom > 0.25) {
        const mx = (o.points[0].x + o.points[1].x) / 2 * zoom;
        const my = (o.points[0].y + o.points[1].y) / 2 * zoom;
        const er = typeof lineElevRange === 'function' ? lineElevRange(o) : { start: o.elevation, min: o.elevation, max: o.elevation, hasRiser: false };
        const elevTxt = er.hasRiser
          ? ` +${(er.min / 1000).toFixed(1)}~${(er.max / 1000).toFixed(1)}m`
          : (er.start != null ? ` +${(er.start / 1000).toFixed(1)}m` : '');
        const tag = isDuct
          ? `${o.label || 'DUCT'} ${o.shape === 'round' ? `Ø${o.diamMm || 400}` : `${o.widthMm || 800}×${o.h || 400}`}${elevTxt}`
          : isBus
            ? `${o.label || 'BUS'} ${o.ratedAmps || 3200}A W${o.widthMm || 200}${elevTxt}`
            : `${o.label || 'TRAY'} W${o.widthMm || 600}${elevTxt}`;
        ctx2d.save();
        ctx2d.font = `bold ${Math.max(10, Math.round(11 / zoom))}px sans-serif`;
        ctx2d.textAlign = 'center'; ctx2d.textBaseline = 'middle';
        const tw = ctx2d.measureText(tag).width;
        ctx2d.fillStyle = 'rgba(25,26,27,0.88)';
        ctx2d.fillRect(mx - tw / 2 - 4, my - 8 / zoom, tw + 8, 16 / zoom);
        ctx2d.fillStyle = color;
        ctx2d.fillText(tag, mx, my);
        ctx2d.restore();
      }
      ctx2d.restore();
    });


    // 碰撞（紅）與淨距不足（黃）外框 — 僅限當前樓層
    state.objects.forEach(o => {
      const onCurrentFloor = (o.floor == null) || (String(o.floor) === String(state.currentFloor));
      if (!onCurrentFloor) return;
      if (collidingIds.has(o.id)) _drawCheckOutline(o, '#ef8773');
      else if (clearanceIds.has(o.id)) _drawCheckOutline(o, '#e0b97f');
    });

    // 其餘規則違反外框：門淨空（紫）、管路衝突（藍）、通道/機架間距（橘）
    const doorViolationIds = new Set(ruleCheckResult.doorViolations);
    const pipeClashIds = new Set(ruleCheckResult.pipeClashes.flatMap(c => [c.a, c.b]));
    const aisleViolationIds = new Set(ruleCheckResult.aisleViolations.map(v => v.id));
    const rackGapIds = new Set(ruleCheckResult.rackGapViolations.flatMap(v => [v.a, v.b]));
    state.objects.forEach(o => {
      if (o.floor != null && String(o.floor) !== String(state.currentFloor)) return;
      if (doorViolationIds.has(o.id)) _drawCheckOutline(o, '#c084fc');
      else if (pipeClashIds.has(o.id)) _drawCheckOutline(o, '#4fa3cb');
      else if (aisleViolationIds.has(o.id) || rackGapIds.has(o.id)) _drawCheckOutline(o, '#e0b97f');
    });

    // Ghost Preview：虛線外框 + 半透明底色顯示即將放置的設備（不用 drawObject，
    // 因為各類型 draw2d() 內部自己會設定 globalAlpha，蓋掉這裡想要的「幽靈」效果）
    if (_hoverWorldPos && getObjDef(state.tool)) {
      const def = getObjDef(state.tool);
      const inlineSnap = _snapInlineAccessory(state.tool, _hoverWorldPos.x, _hoverWorldPos.y);
      const snapped = inlineSnap || snapCenter(_hoverWorldPos.x, _hoverWorldPos.y, def.defaultW, def.defaultD, null, state.tool);
      const inBounds = !scene.bounded ||
        (snapped.x >= 0 && snapped.x <= scene.lengthMm && snapped.y >= 0 && snapped.y <= scene.widthMm);
      if (inBounds) {
        const gw = def.defaultW * zoom, gd = def.defaultD * zoom;
        ctx2d.save();
        ctx2d.translate(snapped.x * zoom, snapped.y * zoom);
        if (inlineSnap) ctx2d.rotate(inlineSnap.rot * Math.PI / 180);
        ctx2d.globalAlpha = inlineSnap ? 0.35 : 0.18;
        ctx2d.fillStyle = def.color || '#4fa3cb';
        ctx2d.fillRect(-gw/2, -gd/2, gw, gd);
        ctx2d.globalAlpha = inlineSnap ? 0.95 : 0.7;
        ctx2d.strokeStyle = inlineSnap ? '#4ade80' : (def.color || '#4fa3cb');
        ctx2d.lineWidth = inlineSnap ? 2 : 1.5;
        ctx2d.setLineDash([5, 4]);
        ctx2d.strokeRect(-gw/2, -gd/2, gw, gd);
        ctx2d.setLineDash([]);
        if (inlineSnap) {
          ctx2d.beginPath();
          ctx2d.arc(0, 0, Math.max(6, Math.min(gw, gd) * 0.45), 0, Math.PI * 2);
          ctx2d.stroke();
        }
        if (gw > 24) {
          ctx2d.fillStyle = inlineSnap ? '#4ade80' : '#d6d6d6';
          ctx2d.font = 'bold 10px sans-serif';
          ctx2d.textAlign = 'center'; ctx2d.textBaseline = 'middle';
          ctx2d.fillText(def.label.split(' ')[0], 0, 0);
        }
        ctx2d.restore();
      }
    }

    // 繪製選取框 (Marquee Box)
    if (isMarquee) {
      const x1 = Math.min(marqueeStart.x, marqueeEnd.x) * zoom;
      const x2 = Math.max(marqueeStart.x, marqueeEnd.x) * zoom;
      const y1 = Math.min(marqueeStart.y, marqueeEnd.y) * zoom;
      const y2 = Math.max(marqueeStart.y, marqueeEnd.y) * zoom;
      const w = x2 - x1;
      const h = y2 - y1;

      ctx2d.save();
      ctx2d.fillStyle = 'rgba(57,148,188, 0.15)';
      ctx2d.fillRect(x1, y1, w, h);
      ctx2d.strokeStyle = '#3994bc';
      ctx2d.lineWidth = 1.5;
      ctx2d.strokeRect(x1, y1, w, h);
      ctx2d.restore();
    }

    ctx2d.restore();

    // 剖線：所有剖面（目前剖面加看深範圍）＋正在畫的草稿
    if (typeof Section !== 'undefined') Section.drawPlanMarks(ctx2d, worldToScreen, zoom);
    if (_cutDraft) {
      const p1 = worldToScreen(_cutDraft.p1.x, _cutDraft.p1.y);
      const p2 = worldToScreen(_cutDraft.p2.x, _cutDraft.p2.y);
      ctx2d.save();
      ctx2d.strokeStyle = '#ef8773';
      ctx2d.lineWidth = 2;
      ctx2d.setLineDash([6, 4]);
      ctx2d.beginPath();
      ctx2d.moveTo(p1.x, p1.y);
      ctx2d.lineTo(p2.x, p2.y);
      ctx2d.stroke();
      ctx2d.setLineDash([]);
      
      ctx2d.fillStyle = '#ef8773';
      ctx2d.beginPath(); ctx2d.arc(p1.x, p1.y, 4, 0, Math.PI * 2); ctx2d.fill();
      ctx2d.beginPath(); ctx2d.arc(p2.x, p2.y, 4, 0, Math.PI * 2); ctx2d.fill();
      
      ctx2d.restore();
    }

    // 繪製量測線段
    if (_measure) {
      const p1 = worldToScreen(_measure.p1.x, _measure.p1.y);
      const p2 = worldToScreen(_measure.p2.x, _measure.p2.y);
      const distMm = Math.hypot(_measure.p2.x - _measure.p1.x, _measure.p2.y - _measure.p1.y);
      ctx2d.save();
      ctx2d.strokeStyle = '#e0b97f';
      ctx2d.lineWidth = 2;
      ctx2d.setLineDash([4, 3]);
      ctx2d.beginPath();
      ctx2d.moveTo(p1.x, p1.y);
      ctx2d.lineTo(p2.x, p2.y);
      ctx2d.stroke();
      ctx2d.setLineDash([]);

      ctx2d.fillStyle = '#e0b97f';
      ctx2d.beginPath(); ctx2d.arc(p1.x, p1.y, 3, 0, Math.PI * 2); ctx2d.fill();
      ctx2d.beginPath(); ctx2d.arc(p2.x, p2.y, 3, 0, Math.PI * 2); ctx2d.fill();

      const midX = (p1.x + p2.x) / 2, midY = (p1.y + p2.y) / 2;
      const label = `${(distMm / 1000).toFixed(2)} m (${Math.round(distMm)} mm)`;
      ctx2d.font = 'bold 12px monospace';
      const tw = ctx2d.measureText(label).width;
      ctx2d.fillStyle = 'rgba(25,26,27,0.85)';
      ctx2d.fillRect(midX - tw/2 - 5, midY - 20, tw + 10, 16);
      ctx2d.fillStyle = '#e0b97f';
      ctx2d.textAlign = 'center'; ctx2d.textBaseline = 'middle';
      ctx2d.fillText(label, midX, midY - 12);
      ctx2d.textAlign = 'left';
      ctx2d.restore();
    }

    // 繪製尺寸標註工具拖曳中的暫存線段（跟量測線畫法一致，顏色改用 dim 的黃色）
    if (_dimDraft) {
      const p1 = worldToScreen(_dimDraft.p1.x, _dimDraft.p1.y);
      const p2 = worldToScreen(_dimDraft.p2.x, _dimDraft.p2.y);
      ctx2d.save();
      ctx2d.strokeStyle = '#e0b97f';
      ctx2d.lineWidth = 2;
      ctx2d.beginPath();
      ctx2d.moveTo(p1.x, p1.y);
      ctx2d.lineTo(p2.x, p2.y);
      ctx2d.stroke();
      ctx2d.fillStyle = '#e0b97f';
      ctx2d.beginPath(); ctx2d.arc(p1.x, p1.y, 3, 0, Math.PI * 2); ctx2d.fill();
      ctx2d.beginPath(); ctx2d.arc(p2.x, p2.y, 3, 0, Math.PI * 2); ctx2d.fill();
      ctx2d.restore();
    }

    // ── 管路草稿繪製（正在拉線中的預覽）─────────────────────
    // ── 繪製管路 / Cable Tray / Busway 草稿與吸附標記（V1.7 MepDraw） ────
    if (typeof MepDraw !== 'undefined') {
      MepDraw.drawDraft(ctx2d, worldToScreen, zoom);
      if (!state.tool && getSelectedIds().length === 1) {
        const selMep = findObject(getSelectedIds()[0]);
        if (selMep) MepDraw.drawGrips(ctx2d, worldToScreen, selMep, zoom);
      }
    }


    // 已選取的 dim 物件：畫出兩端的可拖曳控制點（實心圓，比一般選取框更明顯）
    if (getSelectedIds().length === 1) {
      const selObj = findObject(getSelectedIds()[0]);
      if (selObj && selObj.type === 'dim') {
        const { p1, p2 } = _dimEndpoints(selObj);
        [p1, p2].forEach(pt => {
          const s = worldToScreen(pt.x, pt.y);
          ctx2d.save();
          ctx2d.fillStyle = '#fde047';
          ctx2d.strokeStyle = '#78350f';
          ctx2d.lineWidth = 1.5;
          ctx2d.beginPath();
          ctx2d.arc(s.x, s.y, 5, 0, Math.PI * 2);
          ctx2d.fill();
          ctx2d.stroke();
          ctx2d.restore();
        });
      }
    }

    // 繪製極座標導引虛線 (Polar Alignment Guide)
    if (_activePolarGuide) {
      const { origin, angleDeg } = _activePolarGuide;
      const rad = angleDeg * Math.PI / 180;
      const cos = Math.cos(rad), sin = Math.sin(rad);
      ctx2d.save();
      ctx2d.strokeStyle = 'rgba(57, 148, 188, 0.8)'; // 強調色
      ctx2d.lineWidth = 1.2;
      ctx2d.setLineDash([8, 6]);
      ctx2d.beginPath();
      const span = 200000;
      ctx2d.moveTo((origin.x - cos * span) * zoom, (origin.y - sin * span) * zoom);
      ctx2d.lineTo((origin.x + cos * span) * zoom, (origin.y + sin * span) * zoom);
      ctx2d.stroke();
      ctx2d.restore();
    }

    // 繪製 CAD 智慧物件鎖點標記 (OSNAP Glyphs: 方框/三角/圓圈/菱形/交叉)
    if (_activeSnapTarget) {
      _drawOsnapGlyph(ctx2d, _activeSnapTarget);
    }

    // 繪製動態輸入 HUD (Dynamic Input Badge)
    if (_dragStartWorldPos && _currentMouseWorldPos && (isDragObj || state.tool)) {
      const dx = _currentMouseWorldPos.x - _dragStartWorldPos.x;
      const dy = _currentMouseWorldPos.y - _dragStartWorldPos.y;
      const len = Math.hypot(dx, dy);
      let ang = Math.atan2(-dy, dx) * 180 / Math.PI;
      if (ang < 0) ang += 360;
      _drawDynamicInputBadge(ctx2d, _currentMouseWorldPos.x, _currentMouseWorldPos.y, len, ang, dx, dy);
    }

    ctx2d.restore();

    // 繪製管線／橋架異徑大小頭 (Reducer，使用 worldToScreen 確保座標精準)
    if (typeof findMepReducers === 'function') {
      const floorObjs2 = state.objects.filter(o => o.floor == null || String(o.floor) === String(state.currentFloor));
      const reds = findMepReducers(floorObjs2);
      if (reds.length) {
        const PIPE_C = { chws: '#4fa3cb', chwr: '#ef8773', cdws: '#34d399', cdwr: '#e0b97f', cable: '#a78bfa', power: '#e0b97f', gas: '#86efac', other: '#cccccc' };
        const TRAY_C = { power: '#f97316', elv: '#06b6d4', fiber: '#eab308' };
        const DUCT_C = { supply: '#38bdf8', return: '#818cf8', exhaust: '#f472b6', fresh: '#4ade80' };
        reds.forEach(r => {
          if (typeof MepDraw !== 'undefined' && (!MepDraw.isSystemVisible(r.largeObj) || !MepDraw.isSystemVisible(r.smallObj))) return;
          const col = r.type === 'pipe' ? (PIPE_C[r.largeObj.pipeType] || '#22d3ee') : r.type === 'duct' ? (DUCT_C[r.largeObj.ductSystem] || '#38bdf8') : (TRAY_C[r.largeObj.traySystem] || '#f97316');
          const pSmall = r.pt;
          const pLarge = { x: pSmall.x - r.dirToSmall.x * r.lenMm, y: pSmall.y - r.dirToSmall.y * r.lenMm };
          const nx = -r.dirToSmall.y, ny = r.dirToSmall.x;
          const hwL = Math.max(3 / zoom, r.sizeLarge / 2);
          const hwS = Math.max(1.5 / zoom, r.sizeSmall / 2);
          const c1 = worldToScreen(pLarge.x + nx * hwL, pLarge.y + ny * hwL);
          const c2 = worldToScreen(pSmall.x + nx * hwS, pSmall.y + ny * hwS);
          const c3 = worldToScreen(pSmall.x - nx * hwS, pSmall.y - ny * hwS);
          const c4 = worldToScreen(pLarge.x - nx * hwL, pLarge.y - ny * hwL);
          ctx2d.save();
          ctx2d.beginPath();
          ctx2d.moveTo(c1.x, c1.y);
          ctx2d.lineTo(c2.x, c2.y);
          ctx2d.lineTo(c3.x, c3.y);
          ctx2d.lineTo(c4.x, c4.y);
          ctx2d.closePath();
          ctx2d.fillStyle = '#181a1c';
          ctx2d.fill();
          ctx2d.strokeStyle = col;
          ctx2d.lineWidth = 1.8;
          ctx2d.stroke();
          ctx2d.restore();
        });
      }
    }

    if (typeof MepDraw !== 'undefined') {
      const cw = canvas2d.clientWidth || canvas2d.width;
      const ch = canvas2d.clientHeight || canvas2d.height;
      const floorObjs = state.objects.filter(o => o.floor == null || String(o.floor) === String(state.currentFloor));
      MepDraw.drawLegend(ctx2d, cw, ch, floorObjs);
      if (typeof ElevEdit !== 'undefined') {
        const eb = ElevEdit.getFloorElevBounds(floorObjs);
        ElevEdit.drawElevColorLegend(ctx2d, cw, ch, eb.min, eb.max);
        ElevEdit.renderGripPopover();
      }
    }
    _renderViewRangeHud();

    _drawMinimap();

    // 狀態列更新
    const cnt = state.objects.length;
    const el = document.getElementById('status-obj-count');
    if (el) {
      let txt = `物件：${cnt}`;
      if (collidingIds.size) txt += `｜碰撞：${collidingIds.size}`;
      if (clearanceOn && clearanceIds.size) txt += `｜淨距不足：${clearanceIds.size}`;
      el.textContent = txt;
      el.style.color = collidingIds.size ? '#ef8773' : '';
    }

    const m = getMetrics();
    _checkCapacityWarnings(m);
    _checkRoomPowerDensity(m);

    // ── 底部狀態列指標（Rack/CDU 數量、IT 負載、冷卻容量、功率密度、管路長度） ──
    const metricsEl = document.getElementById('status-metrics');
    if (metricsEl) {
      const coolingCapacityKw = m.totalAirCoolingKw + m.totalCduKw;
      const areaM2 = (scene.lengthMm / 1000) * (scene.widthMm / 1000);
      const powerDensity = areaM2 > 0 ? m.totalRackKw / areaM2 : 0;
      const _polyLenM = type => state.objects
        .filter(o => o.type === type && Array.isArray(o.points) && o.points.length >= 2)
        .reduce((sum, o) => {
          let l = 0;
          for (let i = 0; i < o.points.length - 1; i++) {
            l += Math.hypot(o.points[i + 1].x - o.points[i].x, o.points[i + 1].y - o.points[i].y);
          }
          return sum + l;
        }, 0) / 1000;
      const pipeLenM = _polyLenM('pipe');
      const trayLenM = _polyLenM('cable_tray');
      const busLenM  = _polyLenM('busway');
      const ductLenM = _polyLenM('duct');

      // 白區面積利用率 = 設備投影面積合計 ÷ 白區 zone 面積（P2-4）
      const whiteZoneAreaM2 = state.objects
        .filter(o => o.type === 'zone' && o.purpose === 'white')
        .reduce((s, z) => s + (z.w / 1000) * (z.d / 1000), 0);
      let utilTxt = '';
      if (whiteZoneAreaM2 > 0) {
        const equipAreaM2 = state.objects
          .filter(o => !NON_SOLID.includes(o.type))
          .reduce((s, o) => s + (o.w / 1000) * (o.d / 1000), 0);
        utilTxt = `  白區利用率:${(equipAreaM2 / whiteZoneAreaM2 * 100).toFixed(0)}%`;
      }

      metricsEl.textContent =
        `Rack:${m.racks.length}  CDU:${m.cdus.length}  IT:${m.totalRackKw.toFixed(0)}kW  ` +
        `冷卻:${coolingCapacityKw.toFixed(0)}kW  密度:${powerDensity.toFixed(2)}kW/m²  ` +
        `管線 ${pipeLenM.toFixed(1)}m｜風管 ${ductLenM.toFixed(1)}m｜橋架 ${trayLenM.toFixed(1)}m｜母線 ${busLenM.toFixed(1)}m${utilTxt}`;
    }

    const warnBadge = document.getElementById('rule-warn-badge');
    if (warnBadge) {
      const n = ruleCheckResult.warnings.length;
      warnBadge.textContent = n > 0 ? `(${n})` : '';
    }
  }

  // ── 樓下底圖（Underlay 幽靈模式）：多樓層編輯時繪製樓下一層的淡色參照物件 ──
  function _drawUnderlayFloor(ctx, scale) {
    if (!Array.isArray(state.floors) || state.floors.length < 2) return;
    const sorted = [...state.floors].sort((a, b) => a.id - b.id);
    const curIdx = sorted.findIndex(f => String(f.id) === String(state.currentFloor));
    if (curIdx <= 0) return; // 1F 或最低樓層無樓下底圖
    const flBelow = sorted[curIdx - 1];
    const belowObjs = state.objects.filter(o =>
      String(o.floor) === String(flBelow.id) &&
      o.type !== 'dim' && o.type !== 'note' && o.type !== 'zone' && o.type !== 'pipe'
    );
    if (!belowObjs.length) return;

    ctx.save();
    ctx.globalAlpha = 0.22;
    belowObjs.forEach(o => {
      ctx.save();
      ctx.translate(o.x * scale, o.y * scale);
      ctx.rotate((o.rot || 0) * Math.PI / 180);
      const w = (o.w || 600) * scale, d = (o.d || 600) * scale;

      ctx.fillStyle = '#475569';
      ctx.fillRect(-w / 2, -d / 2, w, d);

      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(-w / 2, -d / 2, w, d);
      ctx.setLineDash([]);

      if (w > 24 && d > 14) {
        ctx.fillStyle = '#cbd5e1';
        ctx.font = `500 ${Math.max(8, Math.min(10, Math.min(w, d) * 0.25))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const txt = o.label || (typeof getObjDef === 'function' ? getObjDef(o.type)?.label : '') || o.type;
        ctx.fillText(`[${flBelow.name}] ${txt}`, 0, 0);
      }
      ctx.restore();
    });
    ctx.restore();
  }

  function toggleUnderlay(force) {
    state.underlay = (force !== undefined) ? !!force : (state.underlay === false);
    _buildPropPanel();
    _redraw();
    if (typeof Toast !== 'undefined') {
      Toast.show(state.underlay !== false ? '樓下底圖：已開啟 (U)' : '樓下底圖：已關閉 (U)', 'info');
    }
  }

  // ── 佈局檢查：碰撞 + 維修淨距 ──────────────────────
  // AABB/前方向量計算與空間網格（Spatial Hash）都定義於 geom.js，
  // 跟 validation.js 共用同一份，避免同樣的公式散落成多份複本。
  const _effAABB = effAABB;
  const _aabbOverlap = aabbOverlap;
  const _frontVec = frontVec;

  // dim 物件的兩端點世界座標，由 x/y(中點)+w(長度)+rot(角度) 反算
  const _dimEndpoints = dimEndpoints; // 定義於 geom.js，dxf.js 匯出也共用同一份

  // ── 智慧物件鎖點系統 (Advanced OSNAP Engine) ───────────────────────────
  let _activeSnapTarget = null; // 當前鎖點目標 { x, y, type, label, objId }
  let _activePolarGuide = null; // 當前極座標導引 { origin: {x,y}, angleDeg, x, y }
  let _dragStartWorldPos = null; // 拖曳/繪製起點世界座標

  function _queryAdvancedOsnap(x, y, excludeId = null) {
    if (state.cad && state.cad.osnap === false) {
      _activeSnapTarget = null;
      return { x, y, snapped: false };
    }
    const threshold = 18 / zoom;
    let bestPt = null;
    let minDist = Infinity;

    const currentFloor = state.currentFloor;
    const targets = state.objects.filter(o => {
      if (excludeId && sameId(o.id, excludeId)) return false;
      if (o.type === 'zone') return false;
      const onCurFloor = (o.floor == null) || (String(o.floor) === String(currentFloor));
      return onCurFloor && _isLayerVisible(o.type);
    });

    const searchRadius = Math.max(1200, threshold * 2.5);
    const nearbyTargets = targets.filter(o => {
      const box = effAABB(o);
      return (
        x >= box.x1 - searchRadius && x <= box.x2 + searchRadius &&
        y >= box.y1 - searchRadius && y <= box.y2 + searchRadius
      );
    });

    if (nearbyTargets.length === 0) {
      _activeSnapTarget = null;
      return { x, y, snapped: false };
    }

    const snapModes = state.cad?.snapModes || { endpoint: true, midpoint: true, center: true, intersection: true, connector: true };

    nearbyTargets.forEach(o => {
      const pts = getObjectSnapPoints(o, snapModes);
      pts.forEach(pt => {
        const d = Math.hypot(x - pt.x, y - pt.y);
        if (d < threshold && d < minDist) {
          minDist = d;
          bestPt = pt;
        }
      });
    });

    // 檢查線段交點 (Intersection)
    if (snapModes.intersection && nearbyTargets.length > 1) {
      for (let i = 0; i < nearbyTargets.length; i++) {
        const segsA = objSegments(nearbyTargets[i]);
        for (let j = i + 1; j < nearbyTargets.length; j++) {
          if (!aabbOverlap(effAABB(nearbyTargets[i]), effAABB(nearbyTargets[j]), 50)) continue;
          const segsB = objSegments(nearbyTargets[j]);
          for (const sA of segsA) {
            for (const sB of segsB) {
              const inter = lineIntersection(sA.p1, sA.p2, sB.p1, sB.p2);
              if (inter) {
                const d = Math.hypot(x - inter.x, y - inter.y);
                if (d < threshold && d < minDist) {
                  minDist = d;
                  bestPt = { type: 'intersection', x: inter.x, y: inter.y, label: '交點 [Intersection]' };
                }
              }
            }
          }
        }
      }
    }

    if (bestPt) {
      _activeSnapTarget = bestPt;
      return { x: bestPt.x, y: bestPt.y, snapped: true, type: bestPt.type, label: bestPt.label };
    }
    _activeSnapTarget = null;
    return { x, y, snapped: false };
  }

  function _snapToEquipment(x, y, excludeId = null) {
    return _queryAdvancedOsnap(x, y, excludeId);
  }

  function _drawOsnapGlyph(ctx, target) {
    const { x, y, type, label } = target;
    const sx = x * zoom, sy = y * zoom;
    ctx.save();
    ctx.lineWidth = 2;

    if (type === 'endpoint') {
      ctx.strokeStyle = '#10b981'; // 綠色端點方框
      ctx.strokeRect(sx - 5, sy - 5, 10, 10);
    } else if (type === 'midpoint') {
      ctx.strokeStyle = '#10b981'; // 綠色中點三角形
      ctx.beginPath();
      ctx.moveTo(sx, sy - 6);
      ctx.lineTo(sx + 6, sy + 5);
      ctx.lineTo(sx - 6, sy + 5);
      ctx.closePath();
      ctx.stroke();
    } else if (type === 'center') {
      ctx.strokeStyle = '#10b981'; // 綠色中心點圓圈
      ctx.beginPath();
      ctx.arc(sx, sy, 6, 0, Math.PI * 2);
      ctx.stroke();
    } else if (type === 'connector') {
      ctx.strokeStyle = '#06b6d4'; // 亮青色菱形 (MEP 接管點)
      ctx.fillStyle = 'rgba(6, 182, 212, 0.25)';
      ctx.beginPath();
      ctx.moveTo(sx, sy - 7);
      ctx.lineTo(sx + 7, sy);
      ctx.lineTo(sx, sy + 7);
      ctx.lineTo(sx - 7, sy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (type === 'intersection') {
      ctx.strokeStyle = '#10b981'; // 綠色交點 X
      ctx.beginPath();
      ctx.moveTo(sx - 5, sy - 5); ctx.lineTo(sx + 5, sy + 5);
      ctx.moveTo(sx + 5, sy - 5); ctx.lineTo(sx - 5, sy + 5);
      ctx.stroke();
    }

    if (label) {
      ctx.font = 'bold 10px monospace';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(31,32,33, 0.9)';
      ctx.fillRect(sx + 10, sy - 14, tw + 8, 16);
      ctx.strokeStyle = (type === 'connector') ? '#06b6d4' : '#10b981';
      ctx.lineWidth = 1;
      ctx.strokeRect(sx + 10, sy - 14, tw + 8, 16);
      ctx.fillStyle = (type === 'connector') ? '#4fa3cb' : '#34d399';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, sx + 14, sy - 6);
    }
    ctx.restore();
  }

  function _drawDynamicInputBadge(ctx, wx, wy, lMm, angleDeg, dxMm, dyMm) {
    if (state.cad && state.cad.dynamicInput === false) return;
    const sx = wx * zoom + 16;
    const sy = wy * zoom + 16;
    const lStr = unitPref === 'm' ? (lMm / 1000).toFixed(3) + 'm' : Math.round(lMm) + 'mm';
    const angStr = Math.round(angleDeg) + '°';
    const dxStr = 'ΔX:' + (unitPref === 'm' ? (dxMm / 1000).toFixed(2) : Math.round(dxMm));
    const dyStr = 'ΔY:' + (unitPref === 'm' ? (dyMm / 1000).toFixed(2) : Math.round(dyMm));
    const line1 = `L: ${lStr}  ∠: ${angStr}`;
    const line2 = `${dxStr}  ${dyStr}`;

    ctx.save();
    ctx.font = '11px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const tw = Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width);

    ctx.fillStyle = 'rgba(31,32,33, 0.92)';
    ctx.fillRect(sx, sy, tw + 12, 34);
    ctx.strokeStyle = '#297aa0';
    ctx.lineWidth = 1;
    ctx.strokeRect(sx, sy, tw + 12, 34);

    ctx.fillStyle = '#4fa3cb';
    ctx.fillText(line1, sx + 6, sy + 4);
    ctx.fillStyle = '#a6a6a6';
    ctx.fillText(line2, sx + 6, sy + 18);
    ctx.restore();
  }

  // 容量供需檢查（空冷/液冷/電力）；>90% 併入規則警告清單（跟著
  // rule-warn-badge 一起顯示數量）。跟 Sim Modal 用同一份 computeMetrics()，
  // 兩處數字保證一致。呼叫時機晚於 _computeChecks()（已經產生本輪的
  // ruleCheckResult），直接 push 進去就會被下面的徽章計數吃到。
  function _checkCapacityWarnings(m) {
    const airSupply = m.totalAirCoolingKw;
    const liquidSupply = m.cduN1CapacityKw; // 最大一台 CDU 停機後的可用容量
    // UPS 只供 IT 負載，故電力需求取 IT kW（冷卻設備用電不在本程式估算範圍）
    const pf = assume('upsPowerFactor');
    const upsSupplyKw = m.totalUpsKva * pf;
    const txSupplyKw = m.totalTransformerKva > 0 ? m.totalTransformerKva * pf : Infinity;
    const powerSupply = Math.min(upsSupplyKw, txSupplyKw);
    const powerDemand = m.totalRackKw;

    const bars = [
      { id: 'air', label: '空冷', demand: m.airLoadKw, supply: airSupply },
      { id: 'liquid', label: '液冷', demand: m.liquidLoadKw, supply: liquidSupply },
      { id: 'power', label: '電力', demand: powerDemand, supply: powerSupply },
    ];

    bars.forEach(b => {
      const pct = (b.supply > 0 && isFinite(b.supply)) ? (b.demand / b.supply) * 100 : (b.demand > 0 ? 999 : 0);
      if (pct > assume('capacityWarnPct') && b.demand > 0) {
        ruleCheckResult.warnings.push({
          severity: 'warn', code: `capacity-${b.id}`, objIds: [],
          message: `${b.label}容量負載率 ${Math.round(pct)}% 已超過 ${assume('capacityWarnPct')}%（需求 ${b.demand.toFixed(0)}kW，供給 ${isFinite(b.supply) ? b.supply.toFixed(0) : '-'}kW）`,
        });
      }
    });
  }

  // R2-3：白區（roomType='whitespace'）功率密度超過場景設定上限時提示，
  // 跟容量儀表板一樣直接併入 ruleCheckResult.warnings（同一個徽章/清單）
  function _checkRoomPowerDensity(m) {
    const limit = scene.whitespacePowerDensityLimitKwM2 ?? 30;
    (m.rooms || []).forEach(r => {
      if (r.roomType === 'whitespace' && r.powerDensity > limit) {
        ruleCheckResult.warnings.push({
          severity: 'warn', code: 'room-power-density', objIds: [r.id],
          message: `「${r.name}」功率密度 ${r.powerDensity.toFixed(1)} kW/m² 已超過白區上限 ${limit} kW/m²`,
        });
      }
    });
  }

  function _computeChecks() {
    collidingIds = new Set();
    clearanceIds = new Set();

    const solids = state.objects.filter(o => !NON_SOLID.includes(o.type) && (o.floor == null || String(o.floor) === String(state.currentFloor)));
    // P0-2：以 2000mm 為 cell 的空間網格取代 O(n²) 全比對，
    // 千櫃級場景下每個物件只需比對同格/鄰格的少量候選物件。
    const spatial = buildSpatialGrid(solids, 2000);

    // 1. AABB 碰撞（含 Z 軸高程重疊檢查；建築構造貼合與「完全在貨櫃內」的設備不判碰撞）
    const isStruct = t => t === 'wall' || t === 'pillar';
    const isCont = t => t === 'container20' || t === 'container40';
    const isInsideBox = (inner, outer) =>
      inner.x1 >= outer.x1 && inner.x2 <= outer.x2 && inner.y1 >= outer.y1 && inner.y2 <= outer.y2;
    solids.forEach(a => {
      const za0 = a.elevation || 0, za1 = za0 + (a.h || getObjDef(a.type)?.defaultH || 2000);
      queryNearby(spatial, a).forEach(b => {
        if (a === b) return;
        if (isStruct(a.type) && isStruct(b.type)) return;
        const zb0 = b.elevation || 0, zb1 = zb0 + (b.h || getObjDef(b.type)?.defaultH || 2000);
        if (za0 >= zb1 || zb0 >= za1) return;
        const ba = _effAABB(a), bb = _effAABB(b);
        if (isCont(a.type) && !isCont(b.type) && isInsideBox(bb, ba)) return;
        if (isCont(b.type) && !isCont(a.type) && isInsideBox(ba, bb)) return;
        if (_aabbOverlap(ba, bb)) {
          collidingIds.add(a.id);
          collidingIds.add(b.id);
        }
      });
    });

    // 2. rack 正面維修淨距（可開關）
    if (clearanceOn) {
      const racks = solids.filter(o => o.type === 'rack');
      racks.forEach(rk => {
        const f = _frontVec(rk);
        const box = _effAABB(rk);
        // 正面外推 CLEARANCE_MM 的淨距帶（rot 為 90 的倍數 → 帶狀 AABB）
        let zone;
        if (Math.abs(f.y) > 0.5) {
          // 正面朝 ±Y
          const y0 = f.y < 0 ? box.y1 - CLEARANCE_MM : box.y2;
          zone = { x1: box.x1, x2: box.x2, y1: y0, y2: y0 + CLEARANCE_MM };
        } else {
          // 正面朝 ±X
          const x0 = f.x < 0 ? box.x1 - CLEARANCE_MM : box.x2;
          zone = { x1: x0, x2: x0 + CLEARANCE_MM, y1: box.y1, y2: box.y2 };
        }
        const blocked = queryNearbyBox(spatial, zone).some(o => {
          if (sameId(o.id, rk.id)) return false;
          return _aabbOverlap(zone, _effAABB(o));
        });
        if (blocked) clearanceIds.add(rk.id);
      });
    }

    // 3. 其餘規則（門淨空 / 管路衝突 / 通道寬度 / 機架面對面間距）
    const currentFloorObjs = state.objects.filter(o => o.floor == null || String(o.floor) === String(state.currentFloor));
    ruleCheckResult = Validation.check(currentFloorObjs, scene);
  }

  // 碰撞/淨距外框（在已 translate(camX,camY) 的 ctx 上繪製）
  function _drawCheckOutline(o, color) {
    ctx2d.save();
    ctx2d.translate(o.x * zoom, o.y * zoom);
    if (o.rot) ctx2d.rotate(o.rot * Math.PI / 180);
    ctx2d.strokeStyle = color;
    ctx2d.lineWidth = 2.5;
    ctx2d.setLineDash([5, 3]);
    ctx2d.strokeRect(-o.w/2 * zoom - 6, -o.d/2 * zoom - 6, o.w * zoom + 12, o.d * zoom + 12);
    ctx2d.setLineDash([]);
    ctx2d.restore();
  }

  function toggleClearance() {
    clearanceOn = !clearanceOn;
    const btn = document.getElementById('btn-clearance');
    if (btn) btn.classList.toggle('active', clearanceOn);
    _redraw();
  }

  function toggleGrid() {
    gridOn = !gridOn;
    if (state.cad) state.cad.grid = gridOn;
    document.getElementById('btn-grid')?.classList.toggle('active', gridOn);
    document.getElementById('cad-btn-grid')?.classList.toggle('active', gridOn);
    _redraw();
  }

  function toggleSnap() {
    snapOn = !snapOn;
    if (state.cad) state.cad.gridSnap = snapOn;
    document.getElementById('btn-snap')?.classList.toggle('active', snapOn);
    document.getElementById('cad-btn-snap')?.classList.toggle('active', snapOn);
  }

  function toggleOsnap() {
    if (!state.cad) state.cad = {};
    state.cad.osnap = !state.cad.osnap;
    document.getElementById('cad-btn-osnap')?.classList.toggle('active', state.cad.osnap);
    if (typeof Toast !== 'undefined') Toast.show(`物件鎖點 (OSNAP): ${state.cad.osnap ? '開啟' : '關閉'}`, 'info');
    _redraw();
  }

  function togglePolar() {
    if (!state.cad) state.cad = {};
    state.cad.polar = !state.cad.polar;
    document.getElementById('cad-btn-polar')?.classList.toggle('active', state.cad.polar);
    if (typeof Toast !== 'undefined') Toast.show(`極座標追蹤 (POLAR): ${state.cad.polar ? '開啟' : '關閉'}`, 'info');
    _redraw();
  }

  function toggleOrtho() {
    if (!state.cad) state.cad = {};
    state.cad.ortho = !state.cad.ortho;
    document.getElementById('cad-btn-ortho')?.classList.toggle('active', state.cad.ortho);
    if (typeof Toast !== 'undefined') Toast.show(`正交鎖定 (ORTHO): ${state.cad.ortho ? '開啟' : '關閉'}`, 'info');
    _redraw();
  }

  // ── 佈局規則警告面板（Warning Panel） ───────────────
  // 只列碰撞/淨距以外的規則（那兩項已經有紅/黃外框，資訊量夠大不用重複列）
  function showRuleWarnings() {
    const existing = document.getElementById('warn-modal');
    if (existing) existing.remove();

    const warnings = ruleCheckResult.warnings;
    const modal = document.createElement('div');
    modal.id = 'warn-modal';
    modal.style.cssText = `
      position:fixed; inset:0; background:rgba(0,0,0,0.75); z-index:500;
      display:flex; align-items:center; justify-content:center; padding:16px;
      backdrop-filter: blur(8px);
    `;

    const rows = warnings.map((w, i) => {
      const canOffset = w.code === 'pipe-clash' && Array.isArray(w.objIds) && w.objIds.length === 2
        && String(w.objIds[0]) !== String(w.objIds[1])
        && typeof ElevEdit !== 'undefined'
        && ElevEdit.isLine(findObject(w.objIds[0])) && ElevEdit.isLine(findObject(w.objIds[1]));
      const offBtn = canOffset
        ? `<button onclick="document.getElementById('warn-modal')?.remove(); App.crossoverOffsetDialog('${w.objIds[0]}','${w.objIds[1]}')"
             style="padding:4px 10px;background:#297aa0;color:#fff;border:1px solid #3994bc;border-radius:6px;font-size:11px;cursor:pointer;flex-shrink:0;">避讓…</button>`
        : '';
      return `
      <div style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,0.06);">
        <i class="ph-fill ${w.severity === 'error' ? 'ph-x-circle' : 'ph-warning-circle'}"
          style="color:${w.severity === 'error' ? '#ef8773' : '#e0b97f'};font-size:18px;flex-shrink:0;"></i>
        <span style="flex:1;font-size:12px;color:#d6d6d6;">${w.message}</span>
        ${offBtn}
        <button onclick="App.jumpToWarning(${i})"
          style="padding:4px 10px;background:#2a2b2c;color:#8cc4de;border:1px solid #3c3d3e;border-radius:6px;font-size:11px;cursor:pointer;flex-shrink:0;">檢視</button>
      </div>`;
    }).join('');

    modal.innerHTML = `
      <div class="glass-panel" style="width:100%;max-width:560px;max-height:70vh;display:flex;flex-direction:column;
        border-radius:16px;overflow:hidden;box-shadow:0 30px 60px rgba(0,0,0,0.8); border:1px solid rgba(255,255,255,0.1) !important;">
        <div style="padding:20px 24px;border-bottom:1px solid rgba(255,255,255,0.08);display:flex;justify-content:space-between;align-items:center;flex-shrink:0;">
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="padding:8px;background:rgba(251,146,60,0.15);border:1px solid rgba(251,146,60,0.3);border-radius:8px;">
              <i class="ph-fill ph-warning" style="color:#e0b97f;font-size:18px;"></i>
            </div>
            <div>
              <div style="font-size:15px;font-weight:800;color:#e6e6e6;">佈局規則檢查 Rule Check</div>
              <div style="font-size:11px;color:#8c8c8c;margin-top:2px;">${warnings.length} 項警告（碰撞/淨距另外用紅/黃外框標示，不重複列在這裡）</div>
              ${typeof LayoutCriteriaUI !== 'undefined' ? `<div style="font-size:11px;color:#a6a6a6;margin-top:2px;">${LayoutCriteriaUI.summaryText()} <a href="#" onclick="document.getElementById('warn-modal')?.remove(); LayoutCriteriaUI.open(); return false;" style="color:#8cc4de;">調整…</a></div>` : ''}
              ${ruleCheckResult.pipePenetrations?.length ? `<div style="font-size:11px;color:#8cc4de;margin-top:2px;">管線穿牆 ${ruleCheckResult.pipePenetrations.length} 處（不算碰撞；套管清單請用「匯出 → 穿牆套管清單」）</div>` : ''}
            </div>
          </div>
          <button onclick="document.getElementById('warn-modal').remove()"
            style="padding:6px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.08);border-radius:8px;color:#a6a6a6;cursor:pointer;">
            <i class="ph ph-x"></i>
          </button>
        </div>
        <div style="overflow-y:auto;flex:1;">
          ${warnings.length ? rows : '<p class="empty-hint" style="padding:24px;">目前沒有規則警告</p>'}
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  }

  function jumpToWarning(index) {
    const w = ruleCheckResult.warnings[index];
    if (!w) return;
    selectObjects(w.objIds);
    const obj = findObject(w.objIds[0]);
    if (obj) {
      camX = canvas2d.width / 2 - obj.x * zoom;
      camY = canvas2d.height / 2 - obj.y * zoom;
    }
    document.getElementById('warn-modal')?.remove();
    _buildPropPanel();
    _redraw();
  }

  // ── R2：房間統計（右鍵選單「統計此房間」）────────────
  // 幾何判定：設備中心點落在房間 AABB 內即計入該房間，跟房間本身的牆體/
  // 面積無關（簡單、跟既有的白區利用率計算方式一致）。
  function showRoomStats(id) {
    const room = findObject(id);
    if (!room || room.type !== 'room') return;

    const box = _effAABB(room);
    const devicesInRoom = state.objects.filter(o =>
      !sameId(o.id, room.id) && o.type !== 'room' &&
      o.x >= box.x1 && o.x <= box.x2 && o.y >= box.y1 && o.y <= box.y2
    );
    const m = computeMetrics(devicesInRoom);
    const areaM2 = (room.w / 1000) * (room.d / 1000);
    const equipAreaM2 = devicesInRoom
      .filter(o => !NON_SOLID.includes(o.type))
      .reduce((s, o) => s + (o.w / 1000) * (o.d / 1000), 0);
    const utilPct = areaM2 > 0 ? (equipAreaM2 / areaM2 * 100) : 0;
    const coolingKw = m.totalAirCoolingKw + m.totalCduKw;
    const powerDensity = areaM2 > 0 ? m.totalRackKw / areaM2 : 0;

    document.getElementById('room-stats-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'room-stats-modal';
    modal.style.cssText = `
      position:fixed; inset:0; background:rgba(0,0,0,0.75); z-index:500;
      display:flex; align-items:center; justify-content:center; padding:16px;
      backdrop-filter: blur(8px);
    `;
    modal.innerHTML = `
      <div class="glass-panel" style="width:100%;max-width:420px;border-radius:16px;overflow:hidden;
        box-shadow:0 30px 60px rgba(0,0,0,0.8); border:1px solid rgba(255,255,255,0.1) !important;">
        <div style="padding:20px 24px;border-bottom:1px solid rgba(255,255,255,0.08);display:flex;align-items:center;gap:10px;">
          <div style="padding:8px;background:rgba(57,148,188,0.15);border:1px solid rgba(57,148,188,0.3);border-radius:8px;">
            <i class="ph-fill ph-chart-bar" style="color:#4fa3cb;font-size:18px;"></i>
          </div>
          <div>
            <div style="font-size:15px;font-weight:800;color:#e6e6e6;">${escapeHtml(room.name || '房間')} 統計</div>
            <div style="font-size:11px;color:#8c8c8c;margin-top:2px;">${ROOM_TYPE_LABELS[room.roomType] || ''} · ${areaM2.toFixed(1)} m²</div>
          </div>
        </div>
        <div style="padding:20px 24px;font-size:12px;color:#cccccc;line-height:2.0;">
          <div>設備數：<b style="color:#e6e6e6;">${devicesInRoom.length}</b> 台</div>
          <div>IT 負載：<b style="color:#e6e6e6;">${m.totalRackKw.toFixed(1)}</b> kW</div>
          <div>冷卻容量：<b style="color:#e6e6e6;">${coolingKw.toFixed(1)}</b> kW（CRAC+Fanwall+Sidecar+CDU）</div>
          <div>功率密度：<b style="color:#e6e6e6;">${powerDensity.toFixed(2)}</b> kW/m²</div>
          <div>面積利用率：<b style="color:#e6e6e6;">${utilPct.toFixed(0)}</b>%（設備投影面積 ÷ 房間面積）</div>
        </div>
        <div style="padding:14px 24px;border-top:1px solid rgba(255,255,255,0.08);display:flex;justify-content:flex-end;">
          <button onclick="document.getElementById('room-stats-modal').remove()"
            style="padding:8px 20px;background:#3994bc;color:white;border:none;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">關閉</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  }

  // ── 繪製格線 ──────────────────────────────────────
  function _drawGrid() {
    if (!gridOn) return;
    const tileScreen = TILE * zoom;
    
    // 細格 (50mm)：僅在放大到一定程度時（10px以上）繪製，以免密集恐懼
    if (tileScreen >= 10) {
      ctx2d.strokeStyle = 'rgba(255,255,255,0.025)'; // 細格
      ctx2d.lineWidth = 0.3;
      const startX = camX % tileScreen;
      const startY = camY % tileScreen;

      ctx2d.beginPath();
      for (let x = startX; x < canvas2d.width; x += tileScreen) {
        ctx2d.moveTo(x, 0); ctx2d.lineTo(x, canvas2d.height);
      }
      for (let y = startY; y < canvas2d.height; y += tileScreen) {
        ctx2d.moveTo(0, y); ctx2d.lineTo(canvas2d.width, y);
      }
      ctx2d.stroke();
    }

    // 中格 (600mm = 12格，對應標準地磚)：100m 尺度場景在中等縮放時的主力格線
    const bigTile = TILE * 12 * zoom;
    if (bigTile >= 6) {
      const bStartX = camX % bigTile;
      const bStartY = camY % bigTile;
      ctx2d.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx2d.lineWidth = 0.5;
      ctx2d.beginPath();
      for (let x = bStartX; x < canvas2d.width; x += bigTile) {
        ctx2d.moveTo(x, 0); ctx2d.lineTo(x, canvas2d.height);
      }
      for (let y = bStartY; y < canvas2d.height; y += bigTile) {
        ctx2d.moveTo(0, y); ctx2d.lineTo(canvas2d.width, y);
      }
      ctx2d.stroke();
    }

    // 大粗格 (3000mm = 60格，R1：100m 尺度場景低倍率縮小時的主格線)
    const giantTile = TILE * 60 * zoom;
    if (giantTile >= 10) {
      const gStartX = camX % giantTile;
      const gStartY = camY % giantTile;
      ctx2d.strokeStyle = 'rgba(255,255,255,0.09)';
      ctx2d.lineWidth = 1;
      ctx2d.beginPath();
      for (let x = gStartX; x < canvas2d.width; x += giantTile) {
        ctx2d.moveTo(x, 0); ctx2d.lineTo(x, canvas2d.height);
      }
      for (let y = gStartY; y < canvas2d.height; y += giantTile) {
        ctx2d.moveTo(0, y); ctx2d.lineTo(canvas2d.width, y);
      }
      ctx2d.stroke();
    }
  }

  // ── 場景邊界 ──────────────────────────────────────
  function _drawSceneBoundary() {
    const x = camX, y = camY;
    const w = scene.lengthMm * zoom, h = scene.widthMm * zoom;

    ctx2d.strokeStyle = '#5a5b5c';
    ctx2d.lineWidth = 1.5;
    ctx2d.strokeRect(x, y, w, h);

    ctx2d.fillStyle = 'rgba(0,0,0,0.28)';
    ctx2d.fillRect(0, 0, canvas2d.width, y);
    ctx2d.fillRect(0, y + h, canvas2d.width, canvas2d.height - y - h);
    ctx2d.fillRect(0, y, x, h);
    ctx2d.fillRect(x + w, y, canvas2d.width - x - w, h);

    if (scene.doorSide) {
      const doorW = scene.doorWidthMm * zoom;
      const doorX = scene.doorSide === 'right' ? x + w - 4 : x;
      const doorY = y + (h - doorW) / 2;
      ctx2d.strokeStyle = '#86cf86';
      ctx2d.lineWidth = 3;
      ctx2d.strokeRect(doorX, doorY, 4, doorW);
    }

    if (zoom * scene.lengthMm > 80) {
      ctx2d.fillStyle = '#3c3d3e';
      ctx2d.font = `${Math.max(10, 12 * zoom / BASE_ZOOM)}px sans-serif`;
      ctx2d.textAlign = 'center'; ctx2d.textBaseline = 'bottom';
      ctx2d.fillText(
        `${(scene.lengthMm/1000).toFixed(1)}m × ${(scene.widthMm/1000).toFixed(1)}m`,
        x + w / 2, y - 4
      );
    }
  }

  // ── Mini Map（右下角縮圖，點擊跳到該位置） ──────────
  let _minimapMeta = null; // { offX, offY, mScale }：點擊換算世界座標用

  function _drawMinimap() {
    const mm = document.getElementById('minimap-canvas');
    if (!mm || !scene) return;
    const mctx = mm.getContext('2d');
    const W = mm.width, H = mm.height;
    mctx.clearRect(0, 0, W, H);
    mctx.fillStyle = '#191a1b';
    mctx.fillRect(0, 0, W, H);

    const pad = 6;
    const mScale = Math.min((W - pad * 2) / scene.lengthMm, (H - pad * 2) / scene.widthMm);
    const offX = (W - scene.lengthMm * mScale) / 2;
    const offY = (H - scene.widthMm * mScale) / 2;
    _minimapMeta = { offX, offY, mScale };

    mctx.strokeStyle = '#5a5b5c';
    mctx.lineWidth = 1;
    mctx.strokeRect(offX, offY, scene.lengthMm * mScale, scene.widthMm * mScale);

    state.objects.forEach(o => {
      const def = getObjDef(o.type);
      if (!def) return;
      const onCurrentFloor = (o.floor == null) || (String(o.floor) === String(state.currentFloor));
      if (!onCurrentFloor) return;

      mctx.fillStyle = (typeof Symbols !== 'undefined' && Symbols.has(o.type)) ? Symbols.colorOf(o.type) : (def.color || '#8c8c8c');
      const w = Math.max(1.5, o.w * mScale), h = Math.max(1.5, o.d * mScale);
      mctx.fillRect(offX + o.x * mScale - w / 2, offY + o.y * mScale - h / 2, w, h);
    });

    // 目前主畫布可視範圍
    const viewX1 = -camX / zoom, viewY1 = -camY / zoom;
    const viewX2 = (canvas2d.width - camX) / zoom, viewY2 = (canvas2d.height - camY) / zoom;
    mctx.strokeStyle = '#3994bc';
    mctx.lineWidth = 1.5;
    mctx.strokeRect(
      offX + viewX1 * mScale, offY + viewY1 * mScale,
      (viewX2 - viewX1) * mScale, (viewY2 - viewY1) * mScale
    );
  }

  function _onMinimapClick(e) {
    if (isZooming()) return;
    if (!_minimapMeta) return;
    const rect = e.target.getBoundingClientRect();
    const px = e.clientX - rect.left, py = e.clientY - rect.top;
    const worldX = (px - _minimapMeta.offX) / _minimapMeta.mScale;
    const worldY = (py - _minimapMeta.offY) / _minimapMeta.mScale;
    camX = canvas2d.width / 2 - worldX * zoom;
    camY = canvas2d.height / 2 - worldY * zoom;
    _redraw();
  }

  // ── 滑鼠與觸控事件 ─────────────────────────────────
  function _bindCanvasEvents() {
    if (_eventsBound) return; // 換場景重新 init 時，canvas2d 是同一個 DOM 節點，不重複綁定
    _eventsBound = true;
    canvas2d.addEventListener('mousedown',  _onMouseDown);
    canvas2d.addEventListener('dblclick',   _onDblClick);
    canvas2d.addEventListener('mousemove',  _onMouseMove);
    canvas2d.addEventListener('mouseup',    _onMouseUp);
    canvas2d.addEventListener('mouseleave', _onMouseLeave);
    canvas2d.addEventListener('wheel',      _onWheel, { passive: false });
    canvas2d.addEventListener('contextmenu', _onContextMenu);
    canvas2d.addEventListener('dragover',   e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    canvas2d.addEventListener('drop',       _onCanvasDrop);
    document.addEventListener('keydown', _onKeyDown);
    document.getElementById('minimap-canvas')?.addEventListener('click', _onMinimapClick);

    // 在 canvas 外放開滑鼠時，也要清空 drag/marquee/pan 狀態，避免狀態卡住
    document.addEventListener('mouseup', e => {
      if (e.target === canvas2d) return;
      if (isDragObj || isPanning || isMarquee) {
        _onMouseUp(e);
      }
    });
    document.addEventListener('mousemove', e => {
      if (e.target === canvas2d) return;
      if (isDragObj || isPanning || isMarquee) {
        _onMouseMove(e);
      }
    });
  }


  // ── 全局頁面雙指與 Ctrl+滾輪縮放阻斷 ─────────────────
  function _bindGlobalListeners() {
    if (_globalListenersBound) return;
    document.addEventListener('wheel', e => {
      _lastWheelTime = Date.now();
      if (e.ctrlKey) {
        e.preventDefault();
      }
    }, { passive: false });
    document.addEventListener('touchstart', e => {
      if (e.touches.length > 1) {
        e.preventDefault();
      }
    }, { passive: false });
    _globalListenersBound = true;
  }

  /** 判斷目前是否正在進行縮放/滾動（或縮放剛結束 300ms 內），用以過濾模擬點擊 */
  function isZooming() {
    return (Date.now() - _lastWheelTime) < 300;
  }

  // ── 從設備庫拖放到畫布：跟「選工具再點一下」放置的是同一套規則 ──
  function _onCanvasDrop(e) {
    e.preventDefault();
    const type = e.dataTransfer.getData('text/plain');
    const def = getObjDef(type);
    if (!def) return;

    const { px, py } = _getPos(e);
    const w = screenToWorld(px, py);
    if (scene.bounded) {
      if (w.x < 0 || w.x > scene.lengthMm || w.y < 0 || w.y > scene.widthMm) return;
    }

    const snapped = snapCenter(w.x, w.y, def.defaultW, def.defaultD, null, type);
    const sameType = state.objects.filter(o => o.type === type).length;

    History.pushSnapshot(`create-${type}`);
    const obj = createObject(type, snapped.x, snapped.y);
    if (obj && def.props.find(p => p.key === 'label')) {
      obj.label = `${type.toUpperCase().substring(0, 4)}-${String(sameType + 1).padStart(2, '0')}`;
    }
    state.objects.push(obj);
    Library.pushRecent(type);
    Library.render();
    _selectObj(obj.id);
    _redraw();
    if (activeTab === 't3') Render3D.build();
  }

  function _getPos(e) {
    const rect = canvas2d.getBoundingClientRect();
    return { px: e.clientX - rect.left, py: e.clientY - rect.top };
  }

  function _onMouseDown(e) {
    if (isZooming()) return;
    const { px, py } = _getPos(e);
    const w = screenToWorld(px, py);

    if (e.button === 1 || e.button === 2) {
      isPanning = true;
      dragStartW = { px, py, camX, camY };
      canvas2d.style.cursor = 'grabbing';
      return;
    }

    if (e.button !== 0) return;
    if (typeof MepDraw !== 'undefined') {
      const hitSys = MepDraw.hitLegend(px, py);
      if (hitSys) {
        MepDraw.toggleSystemVisible(hitSys);
        _redraw();
        return;
      }
    }
    _dragStartWorldPos = { x: w.x, y: w.y };

    // 剖面剪刀工具畫線
    if (state.tool === 'cut') {
      isDragObj = true; // 當成 drag 標記
      _cutDraft = { p1: { x: w.x, y: w.y }, p2: { x: w.x, y: w.y } };
      _redraw();
      return;
    }

    // 量測工具：點一下開始拉線，放開結束；工具保持啟用可連續量測多次
    if (state.tool === 'measure') {
      isDragObj = true;
      const p = { x: snapOn ? snapToGrid(w.x) : w.x, y: snapOn ? snapToGrid(w.y) : w.y };
      _measure = { p1: p, p2: p };
      _redraw();
      return;
    }

    // 放置新物件
    if (state.tool) {
      // 通道隔間／Zone 區域／房間／牆（R2）：拖曳出一個矩形或牆體範圍，放開才定案尺寸
      if (state.tool === 'hot_contain' || state.tool === 'zone' || state.tool === 'room' || state.tool === 'wall') {
        const type = state.tool;
        isDragObj = true;
        _dragMutated = true; // 建立動作本身已算一次變更，resize 階段不需再各自存一次
        const sx = snapToGrid(w.x);
        const sy = snapToGrid(w.y);
        dragStartW = { x: sx, y: sy };

        History.pushSnapshot(`create-${type}`);
        const obj = createObject(type, sx, sy);
        if (type === 'wall') {
          obj.w = TILE;
          obj.d = 200;
          const sameType = state.objects.filter(o => o.type === 'wall').length;
          obj.label = `WALL-${String(sameType + 1).padStart(2, '0')}`;
        } else {
          obj.w = TILE;
          obj.d = TILE;
          if (type === 'hot_contain') {
            const sameType = state.objects.filter(o => o.type === 'hot_contain').length;
            obj.label = `HAC-${String(sameType+1).padStart(2,'0')}`;
          }
          if (type === 'room') {
            const sameType = state.objects.filter(o => o.type === 'room').length;
            obj.name = `房間-${String(sameType+1).padStart(2,'0')}`;
          }
        }
        if (obj && state.activeEquipTypeId && typeof EquipTypes !== 'undefined') {
        const eqType = EquipTypes.getTypeById(state.activeEquipTypeId);
        if (eqType && eqType.category === obj.type) {
          EquipTypes.applyTypeToObject(obj, eqType, true);
        }
      }
      state.objects.push(obj);
        _selectObj(obj.id);
        _redraw();
        return;
      }

      // 尺寸標註：點下第一點，拖曳到第二點，放開定案
      if (state.tool === 'dim') {
        isDragObj = true;
        const snap = _snapToEquipment(w.x, w.y);
        const p = snap.snapped ? snap : (snapOn ? { x: snapToGrid(w.x), y: snapToGrid(w.y) } : { x: w.x, y: w.y });
        _dimDraft = { p1: p, p2: p };
        _redraw();
        return;
      }

      // ── 管路 / 電纜橋架 / Busway 工具：委由 MepDraw 處理吸附與點擊 ───────
      if (typeof MepDraw !== 'undefined' && MepDraw.isTool(state.tool)) {
        MepDraw.handleClick(state.tool, w.x, w.y, e, {
          zoom,
          altKey: e.altKey,
          ortho: e.shiftKey || (state.cad && state.cad.ortho),
          polar: state.cad && state.cad.polar,
          gridSnap: snapOn,
          snapToGrid,
          snapToEquipment: _snapToEquipment,
        }, {
          zoom,
          onCommitted: obj => {
            _selectObj(obj.id);
            _buildPropPanel();
          },
        });
        _redraw();
        return;
      }

      const def = getObjDef(state.tool);
      if (!def) return;
      if (scene.bounded) {
        if (w.x < 0 || w.x > scene.lengthMm || w.y < 0 || w.y > scene.widthMm) return;
      }
      const snapped = snapCenter(w.x, w.y, def.defaultW, def.defaultD, null, state.tool);

      const sameType = state.objects.filter(o => o.type === state.tool).length;
      History.pushSnapshot(`create-${state.tool}`);
      const obj = createObject(state.tool, snapped.x, snapped.y);
      if (obj && def.props.find(p => p.key === 'label')) {
        obj.label = `${state.tool.toUpperCase().substring(0,4)}-${String(sameType+1).padStart(2,'0')}`;
      }
      // 閥件自動吸附管線、插接箱自動吸附 Busway（對齊座標、角度、系統別與高程）
      const bestSnap = obj ? _snapInlineAccessory(state.tool, w.x, w.y) : null;
      if (bestSnap) {
        obj.x = bestSnap.x;
        obj.y = bestSnap.y;
        obj.rot = bestSnap.rot;
        if (state.tool === 'valve') {
          obj.pipeType = bestSnap.target.pipeType || obj.pipeType;
          obj.diamMm = bestSnap.target.diamMm || obj.diamMm;
          obj.elevation = bestSnap.elevAt != null ? bestSnap.elevAt : _defaultPipeElevation(obj.pipeType);
          obj.hostId = String(bestSnap.target.id);
          obj.hostT = typeof ElevEdit !== 'undefined' ? ElevEdit.computeHostT(bestSnap.target, obj.x, obj.y) : 0.5;
          Toast.show(`已吸附至管線 ${bestSnap.target.label || ''}`, 'success');
        } else {
          obj.busSystem = bestSnap.target.busSystem || 'feed_a';
          const busElev = bestSnap.elevAt != null ? bestSnap.elevAt : (bestSnap.target.elevation ?? 2800);
          obj.elevation = Math.max(0, busElev - (obj.h || 350));
          obj.hostId = String(bestSnap.target.id);
          obj.hostT = typeof ElevEdit !== 'undefined' ? ElevEdit.computeHostT(bestSnap.target, obj.x, obj.y) : 0.5;
          obj.label = `TAP-${String(sameType + 1).padStart(2, '0')}`;
          Toast.show(`已吸附至 ${bestSnap.target.label || 'Busway'}`, 'success');
        }
      }
      if (obj && state.activeEquipTypeId && typeof EquipTypes !== 'undefined') {
        const eqType = EquipTypes.getTypeById(state.activeEquipTypeId);
        if (eqType && eqType.category === obj.type) {
          EquipTypes.applyTypeToObject(obj, eqType, true);
        }
      }
      state.objects.push(obj);
      Library.pushRecent(state.tool);
      setTool(null); // 放置完畢即取消連續點擊（setTool 內部會清空選取，需在選取新物件前呼叫）
      Library.render();
      _selectObj(obj.id);
      _redraw();
      return;
    }

    // dim 物件端點拖曳與 MEP 夾點／格式刷：選取模式下優先觸發
    if (!state.tool) {
      if (_rfPickTargetId) {
        const cur = String(state.currentFloor);
        const candidates = state.objects.filter(r =>
          r && (r.type === 'room' || r.type === 'container20' || r.type === 'container40') &&
          (r.floor == null || String(r.floor) === cur)
        );
        const tol = Math.max(200, 14 / zoom);
        let bestBorder = null, bestBorderDist = Infinity;
        let bestInside = null, bestInsideArea = Infinity;
        for (const r of candidates) {
          const rad = -(r.rot || 0) * Math.PI / 180;
          const dx = w.x - r.x, dy = w.y - r.y;
          const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
          const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
          const hw = (r.w || 0) / 2, hd = (r.d || 0) / 2;
          if (Math.abs(lx) <= hw + tol && Math.abs(ly) <= hd + tol) {
            const distEdge = Math.min(Math.abs(Math.abs(lx) - hw), Math.abs(Math.abs(ly) - hd));
            if (distEdge <= tol && distEdge < bestBorderDist) {
              bestBorderDist = distEdge;
              bestBorder = r;
            }
            if (Math.abs(lx) <= hw && Math.abs(ly) <= hd) {
              const area = (r.w || 0) * (r.d || 0);
              if (area < bestInsideArea) { bestInsideArea = area; bestInside = r; }
            }
          }
        }
        const hitTarget = bestBorder || bestInside;
        const rfId = _rfPickTargetId;
        _rfPickTargetId = null;
        canvas2d.style.cursor = 'default';
        if (hitTarget) {
          App.alignRaisedFloorToRoom(rfId, hitTarget.id);
          _selectObj(rfId);
          Toast.show(`已套用「${hitTarget.name || hitTarget.label || hitTarget.type}」範圍`, 'success');
        } else {
          Toast.show('未點到房間或貨櫃，已取消套用', 'info');
        }
        _buildPropPanel();
        _redraw();
        return;
      }
      if (_formatBrushSrc) {
        const target = _hitTest(w.x, w.y);
        if (target && typeof MepDraw !== 'undefined' && MepDraw.copyStyle(_formatBrushSrc, target)) {
          Toast.show(`已套用屬性至 ${target.label || target.type}`, 'success');
          _formatBrushSrc = null;
          canvas2d.style.cursor = 'default';
          _selectObj(target.id);
          _buildPropPanel();
          _redraw();
          return;
        }
        _formatBrushSrc = null;
        canvas2d.style.cursor = 'default';
      }
      // V1.8 Phase 2：對齊高程到參考線模式
      if (typeof ElevEdit !== 'undefined' && ElevEdit.getAlignPending()) {
        const pend = ElevEdit.getAlignPending();
        const refHit = _hitTest(w.x, w.y);
        if (refHit && ElevEdit.isLine(refHit)) {
          const tObjs = pend.targetIds.map(findObject).filter(Boolean);
          const n = ElevEdit.alignLinesElevationTo(tObjs, refHit, pend);
          ElevEdit.cancelAlignPick();
          canvas2d.style.cursor = 'default';
          if (n > 0 && typeof Toast !== 'undefined') Toast.show(`已將 ${n} 條線對齊至 ${refHit.label || refHit.type}`, 'success');
          _redraw();
          if (activeTab === 't3') Render3D.build();
          return;
        }
        ElevEdit.cancelAlignPick();
        canvas2d.style.cursor = 'default';
      }
      const selIds = getSelectedIds();
      if (selIds.length === 1) {
        const selObj = findObject(selIds[0]);
        if (selObj && typeof MepDraw !== 'undefined' && MepDraw.isTool(selObj.type)) {
          const grip = MepDraw.hitGrip(selObj, w.x, w.y, zoom);
          if (grip && MepDraw.startGripDrag(selObj, grip, e)) {
            isDragObj = true;
            canvas2d.style.cursor = 'grabbing';
            _redraw();
            return;
          }
        }
        if (selObj && selObj.type === 'dim') {
          if (isObjectLocked(selObj)) return; // 鎖定狀態下禁止修改端點
          const { p1, p2 } = _dimEndpoints(selObj);
          const pxThreshold = 10 / zoom; // 螢幕 10px 換算成世界座標的距離
          if (Math.hypot(w.x - p1.x, w.y - p1.y) < pxThreshold) {
            History.pushSnapshot('dim-endpoint');
            _dimEndpointDrag = { objId: selObj.id, fixed: p2, which: 'p1' };
            _redraw();
            return;
          }
          if (Math.hypot(w.x - p2.x, w.y - p2.y) < pxThreshold) {
            History.pushSnapshot('dim-endpoint');
            _dimEndpointDrag = { objId: selObj.id, fixed: p1, which: 'p2' };
            _redraw();
            return;
          }
        }
      }
    }

    // 選取 / 拖移物件
    const hit = _hitTest(w.x, w.y);
    if (typeof ElevEdit !== 'undefined') ElevEdit.setActiveGrip(null);
    if (hit) {
      if (e.shiftKey || e.ctrlKey) {
        // Shift/Ctrl 點擊：切換選取（不開始拖曳，避免誤觸移動）
        _toggleSelectObj(hit.id);
        _redraw();
        return;
      }

      // 點擊已經是目前多選/群組一部分的物件時，維持整批選取以便一起拖曳；
      // 否則視為重新選取（取代原本選取，若屬於群組則整個群組一起選取）
      if (!isSelected(hit.id) || getSelectedIds().length <= 1) {
        _selectObj(hit.id);
      }

      // 鎖定保護：可選取檢視屬性，但不能拖曳
      if (isObjectLocked(hit)) {
        isDragObj = false;
        _draggingObjId = null;
        _lockHint(`「${_lockName(hit)}」已鎖定，無法移動（按 L 解鎖）`);
        _redraw();
        return;
      }
      // 一起選取的物件只要有一個鎖定，整批都不動（避免相對位置被拆散）
      const lockedInSel = getSelectedIds().map(findObject).filter(o => o && !sameId(o.id, hit.id) && isObjectLocked(o));
      if (lockedInSel.length) {
        _lockHint(`選取中有 ${lockedInSel.length} 個鎖定物件（${lockedInSel.slice(0, 3).map(_lockName).join('、')}），整批無法移動`);
        _redraw();
        return;
      }
      // 貨櫃：內部有鎖定設備時整組不能移動（否則鎖定的設備會被留在原地）
      if (hit.type === 'container20' || hit.type === 'container40') {
        const cb = _effAABB(hit);
        const lockedInside = state.objects.filter(o => !sameId(o.id, hit.id) && isObjectLocked(o) && (() => {
          const b = _effAABB(o);
          return b.x1 >= cb.x1 && b.x2 <= cb.x2 && b.y1 >= cb.y1 && b.y2 <= cb.y2;
        })());
        if (lockedInside.length) {
          _lockHint(`貨櫃內有 ${lockedInside.length} 台鎖定設備（${lockedInside.slice(0, 3).map(_lockName).join('、')}），請先解鎖再移動貨櫃`);
          _redraw();
          return;
        }
      }

      isDragObj = true;
      _dragMutated = false; // 是否真的移動了，在 mousemove 第一次實際變更座標時才存 snapshot
      _draggingObjId = hit.id; // 真正被拖曳的是滑鼠點下去的這個物件，不是 selectedIds[0]
      dragOffX = w.x - hit.x;
      dragOffY = w.y - hit.y;
      dragStartW = { ...w };
      canvas2d.style.cursor = 'grabbing';

      // 多選/群組連動移動：其餘目前選取的物件，隨主物件位移同樣的 dx/dy
      // 加上樓層過濾與鎖定過濾：已鎖定或非當前樓層物件不得被拖動
      multiMoveLinks = getSelectedIds()
        .filter(id => !sameId(id, hit.id))
        .map(id => findObject(id))
        .filter(Boolean)
        .filter(o => {
          const f = o.floor != null ? String(o.floor) : String(state.floors[0]?.id ?? 0);
          return f === String(state.currentFloor);
        });

      // 任務二：若是貨櫃，記錄內含物件的相對偏移 (已鎖定物件除外)
      if (hit.type === 'container20' || hit.type === 'container40') {
        draggedContainerId = hit.id;
        const cBox = _effAABB(hit);
        linkedObjects = state.objects
          .filter(o => !sameId(o.id, hit.id) && o.type !== 'container20' && o.type !== 'container40')
          .filter(o => {
            const oBox = _effAABB(o);
            return oBox.x1 >= cBox.x1 && oBox.x2 <= cBox.x2 && oBox.y1 >= cBox.y1 && oBox.y2 <= cBox.y2;
          })
          .map(o => ({
            obj: o,
            offX: o.x - hit.x,
            offY: o.y - hit.y
          }));
      } else {
        draggedContainerId = null;
        linkedObjects = [];
      }
    } else {
      if (!e.shiftKey && !e.ctrlKey) {
        _selectObj(null);
      }
      isMarquee = true;
      isPanning = false;
      marqueeStart = { x: w.x, y: w.y };
      marqueeEnd = { x: w.x, y: w.y };
      canvas2d.style.cursor = 'crosshair';
    }
    _redraw();
  }

  function _onMouseMove(e) {
    const { px, py } = _getPos(e);
    if (isPanning && dragStartW) {
      camX = dragStartW.camX + (px - dragStartW.px);
      camY = dragStartW.camY + (py - dragStartW.py);
      _redraw();
      return;
    }
    const w = screenToWorld(px, py);
    _currentMouseWorldPos = w;

    // 狀態列座標
    const gridX = Math.floor(w.x / TILE);
    const gridY = Math.floor(w.y / TILE);
    document.getElementById('status-coords').textContent =
      `${formatLength(w.x)}, ${formatLength(w.y)}`;
    document.getElementById('status-grid').textContent =
      `格: ${gridX}, ${gridY}`;

    // 正交鎖定 (ORTHO)
    if (_dragStartWorldPos && state.cad && state.cad.ortho) {
      const dx = w.x - _dragStartWorldPos.x;
      const dy = w.y - _dragStartWorldPos.y;
      if (Math.abs(dx) > Math.abs(dy)) {
        w.y = _dragStartWorldPos.y;
      } else {
        w.x = _dragStartWorldPos.x;
      }
    }

    // 極座標導引與 OSNAP 即時鎖點計算
    if (_dragStartWorldPos && state.cad && state.cad.polar !== false) {
      const dx = w.x - _dragStartWorldPos.x;
      const dy = w.y - _dragStartWorldPos.y;
      const polar = snapToPolarAngle(dx, dy);
      if (polar.snapped) {
        _activePolarGuide = { origin: _dragStartWorldPos, angleDeg: polar.angleDeg, x: w.x, y: w.y };
      } else {
        _activePolarGuide = null;
      }
    } else {
      _activePolarGuide = null;
    }

    if (isDragObj || state.tool) {
      _queryAdvancedOsnap(w.x, w.y, _draggingObjId);
    } else {
      _activeSnapTarget = null;
    }

    // Ghost Preview：放置設備工具啟用時，滑鼠移動就重繪一次半透明預覽
    if (state.tool && state.tool !== 'cut' && state.tool !== 'measure' && state.tool !== 'hot_contain'
        && state.tool !== 'zone' && state.tool !== 'dim' && state.tool !== 'pipe' && state.tool !== 'cable_tray' && state.tool !== 'busway' && state.tool !== 'duct'
        && state.tool !== 'room' && state.tool !== 'wall'
        && !isDragObj && getObjDef(state.tool)) {
      _hoverWorldPos = w;
      _redraw();
    } else {
      _hoverWorldPos = null;
    }

    // 管路/橋架/Busway 工具：即時更新落點與吸附預覽
    if (typeof MepDraw !== 'undefined' && MepDraw.isTool(state.tool)) {
      MepDraw.handleMouseMove(state.tool, w.x, w.y, e, {
        zoom,
        altKey: e.altKey,
        ortho: e.shiftKey || (state.cad && state.cad.ortho),
        polar: state.cad && state.cad.polar,
        gridSnap: snapOn,
        snapToGrid,
        snapToEquipment: _snapToEquipment,
      });
      _redraw();
      return;
    }

    if (typeof MepDraw !== 'undefined' && MepDraw.isGripDragging()) {
      MepDraw.moveGripDrag(w.x, w.y, e, {
        zoom,
        altKey: e.altKey,
        ortho: e.shiftKey || (state.cad && state.cad.ortho),
        polar: state.cad && state.cad.polar,
        gridSnap: snapOn,
        snapToGrid,
        snapToEquipment: _snapToEquipment,
      });
      _redraw();
      return;
    }

    if (state.tool === 'cut' && isDragObj && _cutDraft) {
      let p2 = { x: w.x, y: w.y };
      if (e.shiftKey || (state.cad && state.cad.ortho)) {
        const dx = Math.abs(w.x - _cutDraft.p1.x);
        const dy = Math.abs(w.y - _cutDraft.p1.y);
        if (dx >= dy) p2 = { x: w.x, y: _cutDraft.p1.y };
        else p2 = { x: _cutDraft.p1.x, y: w.y };
      }
      _cutDraft.p2 = p2;
      _redraw();
      return;
    }

    if (state.tool === 'measure' && isDragObj && _measure) {
      let px = snapOn ? snapToGrid(w.x) : w.x;
      let py = snapOn ? snapToGrid(w.y) : w.y;
      if (e.shiftKey || (state.cad && state.cad.ortho)) {
        const dx = Math.abs(px - _measure.p1.x);
        const dy = Math.abs(py - _measure.p1.y);
        if (dx >= dy) py = _measure.p1.y;
        else px = _measure.p1.x;
      }
      _measure.p2 = { x: px, y: py };
      _redraw();
      return;
    }

    if (state.tool === 'dim' && isDragObj && _dimDraft) {
      const snap = _snapToEquipment(w.x, w.y);
      let p2 = snap.snapped ? snap : (snapOn ? { x: snapToGrid(w.x), y: snapToGrid(w.y) } : { x: w.x, y: w.y });
      if (!snap.snapped && (e.shiftKey || (state.cad && state.cad.ortho))) {
        const dx = Math.abs(p2.x - _dimDraft.p1.x);
        const dy = Math.abs(p2.y - _dimDraft.p1.y);
        if (dx >= dy) p2 = { x: p2.x, y: _dimDraft.p1.y };
        else p2 = { x: _dimDraft.p1.x, y: p2.y };
      }
      _dimDraft.p2 = p2;
      _redraw();
      return;
    }

    // 既有 dim 物件的端點拖曳（在選取模式下，靠近端點時觸發，見 _onMouseDown）
    if (_dimEndpointDrag) {
      const obj = findObject(_dimEndpointDrag.objId);
      if (obj) {
        const snap = _snapToEquipment(w.x, w.y);
        const moving = snap.snapped ? snap : (snapOn ? { x: snapToGrid(w.x), y: snapToGrid(w.y) } : { x: w.x, y: w.y });
        const fixed = _dimEndpointDrag.fixed;
        const dx = moving.x - fixed.x, dy = moving.y - fixed.y;
        obj.w = Math.max(1, Math.hypot(dx, dy));
        obj.rot = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
        obj.x = (fixed.x + moving.x) / 2;
        obj.y = (fixed.y + moving.y) / 2;
        // p1 永遠是 rot=0 方向的起點；拖 p1 時線段方向相反，角度要反過來存
        if (_dimEndpointDrag.which === 'p1') {
          obj.rot = (obj.rot + 180) % 360;
        }
      }
      _redraw();
      return;
    }

    if ((state.tool === 'hot_contain' || state.tool === 'zone' || state.tool === 'room') && isDragObj && getPrimarySelected()) {
      const mx = snapToGrid(w.x);
      const my = snapToGrid(w.y);

      const minX = Math.min(dragStartW.x, mx);
      const maxX = Math.max(dragStartW.x, mx);
      const minY = Math.min(dragStartW.y, my);
      const maxY = Math.max(dragStartW.y, my);

      const width = Math.max(TILE, maxX - minX);
      const depth = Math.max(TILE, maxY - minY);
      const cx = minX + width / 2;
      const cy = minY + depth / 2;

      const obj = findObject(getPrimarySelected());
      if (obj) {
        obj.x = cx;
        obj.y = cy;
        obj.w = width;
        obj.d = depth;
      }
      _redraw();
      return;
    }

    if (state.tool === 'wall' && isDragObj && getPrimarySelected()) {
      const mx = snapToGrid(w.x);
      const my = snapToGrid(w.y);

      const dx = mx - dragStartW.x;
      const dy = my - dragStartW.y;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      const obj = findObject(getPrimarySelected());
      if (obj) {
        const wallThick = 200;
        // 按住 Shift 可自由拉出方塊形障礙物，預設為智慧正交牆 (水平或垂直)
        if (e.shiftKey && absDx >= TILE && absDy >= TILE) {
          const minX = Math.min(dragStartW.x, mx);
          const maxX = Math.max(dragStartW.x, mx);
          const minY = Math.min(dragStartW.y, my);
          const maxY = Math.max(dragStartW.y, my);
          obj.w = Math.max(TILE, maxX - minX);
          obj.d = Math.max(TILE, maxY - minY);
          obj.x = minX + obj.w / 2;
          obj.y = minY + obj.d / 2;
          obj.rot = 0;
        } else if (absDx >= absDy) {
          // 水平牆 (X 軸方向)
          const len = Math.max(TILE, absDx);
          obj.w = len;
          obj.d = wallThick;
          obj.rot = 0;
          obj.x = dragStartW.x + (dx >= 0 ? len / 2 : -len / 2);
          obj.y = dragStartW.y;
        } else {
          // 垂直牆 (Y 軸方向)
          const len = Math.max(TILE, absDy);
          obj.w = wallThick;
          obj.d = len;
          obj.rot = 0;
          obj.x = dragStartW.x;
          obj.y = dragStartW.y + (dy >= 0 ? len / 2 : -len / 2);
        }
      }
      _redraw();
      return;
    }

    if (isMarquee) {
      marqueeEnd = { x: w.x, y: w.y };
      _redraw();
      return;
    }

    if (isPanning && dragStartW) {
      camX = dragStartW.camX + (px - dragStartW.px);
      camY = dragStartW.camY + (py - dragStartW.py);
      _redraw();
      return;
    }



    if (isDragObj && _draggingObjId) {
      const obj = findObject(_draggingObjId);
      if (obj && !isObjectLocked(obj)) {
        const newX = w.x - dragOffX;
        const newY = w.y - dragOffY;
        // R2-2：door 優先試牆線吸附；valve/busway_tap 優先試管線/Busway 吸附
        const wallSnap = obj.type === 'door' ? _snapDoorToWall(newX, newY) : null;
        const inlineDragSnap = _snapInlineAccessory(obj.type, newX, newY);
        const snapped = wallSnap || inlineDragSnap || snapCenter(newX, newY, obj.w, obj.d, obj.id, obj.type);
        if (scene.bounded) {
          snapped.x = Math.max(obj.w/2, Math.min(scene.lengthMm - obj.w/2, snapped.x));
          snapped.y = Math.max(obj.d/2, Math.min(scene.widthMm  - obj.d/2, snapped.y));
        }

        if (!_dragMutated && (snapped.x !== obj.x || snapped.y !== obj.y)) {
          History.pushSnapshot('move');
          _dragMutated = true;
        }

        const dx = snapped.x - obj.x;
        const dy = snapped.y - obj.y;

        obj.x = snapped.x;
        obj.y = snapped.y;
        if (wallSnap) obj.rot = wallSnap.rot;
        if (inlineDragSnap) {
          obj.rot = inlineDragSnap.rot;
          if (obj.type === 'valve') {
            obj.pipeType = inlineDragSnap.target.pipeType || obj.pipeType;
            obj.diamMm = inlineDragSnap.target.diamMm || obj.diamMm;
            obj.elevation = inlineDragSnap.elevAt != null ? inlineDragSnap.elevAt : _defaultPipeElevation(obj.pipeType);
            obj.hostId = String(inlineDragSnap.target.id);
            obj.hostT = typeof ElevEdit !== 'undefined' ? ElevEdit.computeHostT(inlineDragSnap.target, obj.x, obj.y) : 0.5;
          } else if (obj.type === 'busway_tap') {
            const busElev = inlineDragSnap.elevAt != null ? inlineDragSnap.elevAt : (inlineDragSnap.target.elevation ?? 2800);
            obj.elevation = Math.max(0, busElev - (obj.h || 350));
            obj.hostId = String(inlineDragSnap.target.id);
            obj.hostT = typeof ElevEdit !== 'undefined' ? ElevEdit.computeHostT(inlineDragSnap.target, obj.x, obj.y) : 0.5;
          }
        } else if (obj.hostId != null && (obj.type === 'valve' || obj.type === 'busway_tap')) {
          delete obj.hostId;
          delete obj.hostT;
        }

        // 若拖曳物件為管路、電纜橋架、Busway 或風管，同步平移所有節點點位
        if ((obj.type === 'pipe' || obj.type === 'cable_tray' || obj.type === 'busway' || obj.type === 'duct') && Array.isArray(obj.points)) {
          obj.points.forEach(p => { p.x += dx; p.y += dy; });
        }

        // 平移連動：貨櫃內含物件
        if (sameId(obj.id, draggedContainerId) && linkedObjects.length > 0) {
          linkedObjects.forEach(link => {
            link.obj.x += dx;
            link.obj.y += dy;
            if ((link.obj.type === 'pipe' || link.obj.type === 'cable_tray' || link.obj.type === 'busway') && Array.isArray(link.obj.points)) {
              link.obj.points.forEach(p => { p.x += dx; p.y += dy; });
            }
          });
        }

        // 平移連動：多選/群組其餘物件
        multiMoveLinks.forEach(o => {
          o.x += dx;
          o.y += dy;
          if ((o.type === 'pipe' || o.type === 'cable_tray' || o.type === 'busway') && Array.isArray(o.points)) {
            o.points.forEach(p => { p.x += dx; p.y += dy; });
          }
        });

        _redraw();
      }
      return;
    }

    const hit = _hitTest(w.x, w.y);
    const newHover = hit ? hit.id : null;
    if (newHover !== hoverObjId) {
      hoverObjId = newHover;
      canvas2d.style.cursor = hit ? 'pointer' : (state.tool ? 'crosshair' : 'default');
      _redraw();
    }
  }

  function _onMouseUp(e) {
    if (isZooming()) {
      isDragObj = false;
      isPanning = false;
      isMarquee = false;
      dragStartW = null;
      _draggingObjId = null;
      canvas2d.style.cursor = state.tool ? 'crosshair' : 'default';
      return;
    }
    if (typeof MepDraw !== 'undefined' && MepDraw.isGripDragging()) {
      MepDraw.endGripDrag(zoom);
      isDragObj = false;
      canvas2d.style.cursor = 'default';
      _buildPropPanel();
      _redraw();
      return;
    }
    if (state.tool === 'cut' && _cutDraft) {
      isDragObj = false;
      const d = _cutDraft; _cutDraft = null;
      setTool(null); // 畫完剖面線退回選取模式
      if (e.shiftKey || (state.cad && state.cad.ortho)) {
        const dx = Math.abs(d.p2.x - d.p1.x);
        const dy = Math.abs(d.p2.y - d.p1.y);
        if (dx >= dy) d.p2.y = d.p1.y;
        else d.p2.x = d.p1.x;
      }
      if (Math.hypot(d.p2.x - d.p1.x, d.p2.y - d.p1.y) > 300) {
        const sec = Section.addFromLine(d.p1, d.p2, { desc: '自訂' });
        Toast.show(`已建立剖面 ${sec.name}，切到「剖面」分頁查看`, 'success');
      }
      _redraw();
      return;
    }
    if (state.tool === 'measure') {
      isDragObj = false; // 量測工具保持啟用，可連續量測；ESC 或切換其他工具才離開
      _redraw();
      return;
    }
    if (state.tool === 'hot_contain' || state.tool === 'zone' || state.tool === 'room' || state.tool === 'wall') {
      isDragObj = false;
      const obj = findObject(getPrimarySelected());
      if (obj && state.tool === 'wall') {
        // 若使用者只是單純點擊一下未拖曳，給予預設長度 1800mm
        if (obj.w <= TILE && obj.d <= 200) {
          obj.w = 1800;
          obj.d = 200;
        }
      }
      setTool(null); // 設置完成退回選取模式
      _redraw();
      if (activeTab === 't3') Render3D.build();
      return;
    }
    if (state.tool === 'dim') {
      isDragObj = false;
      if (_dimDraft) {
        const { p1, p2 } = _dimDraft;
        const length = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        _dimDraft = null;
        if (length >= 50) { // 太短視為誤觸，不建立物件
          History.pushSnapshot('create-dim');
          const rot = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180 / Math.PI + 360) % 360;
          const obj = createObject('dim', (p1.x + p2.x) / 2, (p1.y + p2.y) / 2, { w: length, rot });
          if (obj && state.activeEquipTypeId && typeof EquipTypes !== 'undefined') {
        const eqType = EquipTypes.getTypeById(state.activeEquipTypeId);
        if (eqType && eqType.category === obj.type) {
          EquipTypes.applyTypeToObject(obj, eqType, true);
        }
      }
      state.objects.push(obj);
          setTool(null); // 畫完一條標註線退回選取模式；setTool 內部會清空選取，必須先呼叫再選取新物件
          _selectObj(obj.id);
          _redraw();
          return;
        }
      }
      setTool(null);
      _redraw();
      return;
    }
    if (_dimEndpointDrag) {
      _dimEndpointDrag = null;
      _redraw();
    }

    if (isMarquee) {
      isMarquee = false;
      const x1 = Math.min(marqueeStart.x, marqueeEnd.x);
      const x2 = Math.max(marqueeStart.x, marqueeEnd.x);
      const y1 = Math.min(marqueeStart.y, marqueeEnd.y);
      const y2 = Math.max(marqueeStart.y, marqueeEnd.y);
      const dist = Math.hypot(marqueeEnd.x - marqueeStart.x, marqueeEnd.y - marqueeStart.y);

      if (dist > 20) {
        const boxed = new Set();
        state.objects.forEach(o => {
          if (!_isLayerVisible(o.type)) return;
          // 只框選當前樓層的物件（其他樓層在 2D 畫布上不顯示）
          if (o.floor != null && String(o.floor) !== String(state.currentFloor)) return;
          if (o.type === 'room') {
            // 房間只有當框選矩形完全包覆整個房間外框時才選中，避免局部框選設備時誤選房間
            const hw = o.w / 2, hd = o.d / 2;
            if (x1 <= o.x - hw && x2 >= o.x + hw && y1 <= o.y - hd && y2 >= o.y + hd) {
              boxed.add(o.id);
            }
            return;
          }
          if (o.x >= x1 && o.x <= x2 && o.y >= y1 && o.y <= y2) {
            const members = _groupMembers(o.id);
            members.forEach(mid => boxed.add(mid));
          }
        });

        if (e.shiftKey || e.ctrlKey) {
          const current = new Set(getSelectedIds());
          boxed.forEach(id => current.add(id));
          selectObjects([...current]);
        } else {
          selectObjects([...boxed]);
        }
        _buildPropPanel();
      }
      _redraw();
    }

    if (_dragMutated && _draggingObjId && typeof ElevEdit !== 'undefined') {
      const dObj = findObject(_draggingObjId);
      if (dObj && ElevEdit.isLine(dObj)) ElevEdit.syncHostedAccessories([dObj.id], false);
    }
    isDragObj = false;
    isPanning = false;
    dragStartW = null;
    draggedContainerId = null;
    linkedObjects = [];
    _draggingObjId = null;
    _dragStartWorldPos = null;
    _activePolarGuide = null;
    _activeSnapTarget = null;
    if (step === 'pipes') {
      canvas2d.style.cursor = 'crosshair';
    } else {
      canvas2d.style.cursor = state.tool ? 'crosshair' : (hoverObjId ? 'pointer' : 'default');
    }
  }

  function _onMouseLeave() {
    isDragObj = false;
    isPanning = false;
    isMarquee = false;
    hoverObjId = null;
    draggedContainerId = null;
    linkedObjects = [];
    multiMoveLinks = [];
    _draggingObjId = null;
    _dimDraft = null;
    _dimEndpointDrag = null;
    _redraw();
  }

  function _onDblClick(e) {
    if (typeof MepDraw !== 'undefined' && MepDraw.isTool(state.tool) && MepDraw.getDraft()) {
      MepDraw.handleDblClick({
        zoom,
        onCommitted: obj => { _selectObj(obj.id); _buildPropPanel(); },
      });
      _redraw();
    }
  }

  // ── 右鍵情境選單（P3-1）：純 UI 接線，動作都已存在於 App ──────────
  function _onContextMenu(e) {
    if (isZooming()) return;
    e.preventDefault();
    if (typeof MepDraw !== 'undefined' && MepDraw.isTool(state.tool) && MepDraw.getDraft()) {
      _showMepDrawContextMenu(e.clientX, e.clientY);
      return;
    }
    const { px, py } = _getPos(e);
    const w = screenToWorld(px, py);
    if (!state.tool && getSelectedIds().length === 1 && typeof MepDraw !== 'undefined') {
      const selObj = findObject(getSelectedIds()[0]);
      if (selObj && MepDraw.isTool(selObj.type)) {
        const grip = MepDraw.hitGrip(selObj, w.x, w.y, zoom);
        if (grip && grip.kind === 'vertex') {
          _showMepGripContextMenu(e.clientX, e.clientY, selObj, grip);
          return;
        }
      }
    }
    const hit = _hitTest(w.x, w.y);
    if (hit && !isSelected(hit.id)) {
      _selectObj(hit.id);
    } else if (!hit) {
      _selectObj(null);
    }
    _showContextMenu(e.clientX, e.clientY);
  }

  function hideContextMenu() {
    document.getElementById('ctx-menu')?.remove();
    document.removeEventListener('click', hideContextMenu);
  }

  function _showMepDrawContextMenu(screenX, screenY) {
    hideContextMenu();
    const draft = typeof MepDraw !== 'undefined' ? MepDraw.getDraft() : null;
    if (!draft) return;
    const menu = document.createElement('div');
    menu.id = 'ctx-menu';
    menu.style.cssText = `position:fixed;left:${screenX}px;top:${screenY}px;z-index:2000;min-width:168px;` +
      `background:#232425;border:1px solid #3c3d3e;border-radius:8px;padding:4px;` +
      `box-shadow:0 8px 24px rgba(0,0,0,0.45);font-family:var(--font-sans);`;
    const mk = (icon, label, fn, disabled = false, danger = false) => {
      const b = document.createElement('button');
      b.disabled = disabled;
      b.style.cssText = `display:flex;align-items:center;gap:8px;width:100%;padding:7px 12px;background:transparent;border:none;` +
        `color:${danger ? '#ef8773' : '#d6d6d6'};font-size:12.5px;text-align:left;cursor:${disabled ? 'default' : 'pointer'};` +
        `opacity:${disabled ? 0.35 : 1};border-radius:6px;`;
      b.innerHTML = `<i class="ph ${icon}" style="width:14px;"></i>${label}`;
      b.onclick = () => { hideContextMenu(); fn(); _redraw(); };
      menu.appendChild(b);
    };
    mk('ph-check', '完成這條', () => _commitPipe(), draft.points.length < 2);
    mk('ph-arrow-u-up-left', '復原上一點', () => MepDraw.undoLastPoint(), false);
    mk('ph-x', '取消這條', () => MepDraw.cancelDraft(), false, true);
    document.body.appendChild(menu);
    setTimeout(() => document.addEventListener('click', hideContextMenu), 0);
  }

  function _showMepGripContextMenu(screenX, screenY, obj, grip) {
    hideContextMenu();
    const menu = document.createElement('div');
    menu.id = 'ctx-menu';
    menu.style.cssText = `position:fixed;left:${screenX}px;top:${screenY}px;z-index:2000;min-width:176px;` +
      `background:#232425;border:1px solid #3c3d3e;border-radius:8px;padding:4px;` +
      `box-shadow:0 8px 24px rgba(0,0,0,0.45);font-family:var(--font-sans);`;
    const mk = (icon, label, fn, disabled = false, danger = false) => {
      const b = document.createElement('button');
      b.disabled = disabled;
      b.style.cssText = `display:flex;align-items:center;gap:8px;width:100%;padding:7px 12px;background:transparent;border:none;` +
        `color:${danger ? '#ef8773' : '#d6d6d6'};font-size:12.5px;text-align:left;cursor:${disabled ? 'default' : 'pointer'};` +
        `opacity:${disabled ? 0.35 : 1};border-radius:6px;`;
      b.innerHTML = `<i class="ph ${icon}" style="width:14px;"></i>${label}`;
      b.onclick = () => { hideContextMenu(); fn(); _redraw(); };
      menu.appendChild(b);
    };
    const isEnd = (grip.index === 0 || grip.index === obj.points.length - 1);
    if (isEnd) {
      mk('ph-arrow-right', '從這個端點繼續畫', () => continueMepEndpoint(obj.id, grip.index));
    } else {
      mk('ph-trash', '刪除節點', () => deleteMepVertex(obj.id, grip.index), obj.points.length <= 2, true);
      mk('ph-scissors', '從這裡拆成兩條', () => splitMepVertex(obj.id, grip.index), obj.points.length < 3);
    }
    document.body.appendChild(menu);
    setTimeout(() => document.addEventListener('click', hideContextMenu), 0);
  }

  function continueMepEndpoint(id, endIdx) {
    const obj = findObject(id);
    if (!obj || typeof MepDraw === 'undefined') return false;
    state.tool = obj.type;
    document.querySelectorAll('.tool-btn[data-tool-action]').forEach(btn =>
      btn.classList.toggle('active', btn.dataset.toolAction === state.tool));
    MepDraw.renderOptionsBar(state.tool);
    return MepDraw.continueFromEndpoint(obj, endIdx);
  }

  function deleteMepVertex(id, idx) {
    const obj = findObject(id);
    if (!obj || typeof MepDraw === 'undefined') return false;
    const ok = MepDraw.deleteVertex(obj, idx);
    if (ok) { _buildPropPanel(); _redraw(); }
    return ok;
  }

  function splitMepVertex(id, idx) {
    const obj = findObject(id);
    if (!obj || typeof MepDraw === 'undefined') return null;
    const copy = MepDraw.splitAtVertex(obj, idx);
    if (copy) { _buildPropPanel(); _redraw(); }
    return copy;
  }

  function mergeSelectedMep() {
    const ids = getSelectedIds();
    if (ids.length !== 2 || typeof MepDraw === 'undefined') return null;
    const objs = ids.map(findObject).filter(Boolean);
    const merged = MepDraw.mergeLines(objs);
    if (merged) {
      _selectObj(merged.id);
      _buildPropPanel();
      _redraw();
    }
    return merged;
  }

  function startFormatBrush(id) {
    const obj = findObject(id);
    if (!obj || typeof MepDraw === 'undefined' || !MepDraw.isTool(obj.type)) return false;
    _formatBrushSrc = obj;
    canvas2d.style.cursor = 'copy';
    if (typeof Toast !== 'undefined') Toast.show('請點擊要套用屬性的同類線段（Esc 取消）', 'info');
    return true;
  }

  async function layoutAlongRacksDialog() {
    if (typeof MepDraw === 'undefined' || typeof Dialog === 'undefined' || !Dialog.form) return false;
    const objs = getSelectedIds().map(findObject).filter(Boolean);
    if (!objs.length) return false;
    const res = await Dialog.form({
      title: '沿這排機櫃佈設管線／橋架／母線',
      fields: [
        { key: 'toolType', label: '類型', type: 'select', value: 'busway', options: [
          { value: 'busway', label: '母線 (Busway)' },
          { value: 'cable_tray', label: '橋架 (Cable Tray)' },
          { value: 'pipe', label: '管線 (Pipe)' },
        ]},
        { key: 'side', label: '位置側', type: 'select', value: 'back', options: [
          { value: 'back', label: '背面側' },
          { value: 'front', label: '正面側' },
        ]},
        { key: 'offsetMm', label: '距機櫃外緣距離 (mm)', type: 'number', value: typeof assume === 'function' ? assume('rackRowMepOffsetMm') : 600 },
        { key: 'overhangMm', label: '兩端延伸 (mm)', type: 'number', value: typeof assume === 'function' ? assume('rackRowMepOverhangMm') : 500 },
        { key: 'elevation', label: '高程 (mm)', type: 'number', value: typeof assume === 'function' ? assume('buswayElevMm') : 2800 },
        { key: 'addTaps', label: 'Busway 每櫃加 Tap Box', type: 'checkbox', value: true },
      ],
    });
    if (!res) return false;
    const out = MepDraw.layoutAlongRacks(objs, {
      toolType: res.toolType,
      side: res.side,
      offsetMm: Number(res.offsetMm),
      overhangMm: Number(res.overhangMm),
      elevation: Number(res.elevation),
      addTaps: !!res.addTaps,
    });
    if (out && out.line) {
      _selectObj(out.line.id);
      _redraw();
      if (activeTab === 't3') Render3D.build();
      if (typeof Toast !== 'undefined') {
        Toast.show(`已沿機櫃排佈設 ${out.line.label}${out.taps?.length ? `（含 ${out.taps.length} 個 Tap Box）` : ''}`, 'success');
      }
    }
    return !!out;
  }

  function _showContextMenu(screenX, screenY) {
    hideContextMenu();
    const ids = getSelectedIds();
    const hasSelection = ids.length > 0;
    const first = ids[0] && findObject(ids[0]);
    const isGroup = ids.length > 1 && first?.groupId != null && ids.every(id => findObject(id)?.groupId === first.groupId);
    const hasClipboard = _clipboard.length > 0;

    const item = (icon, label, onclick, opts = {}) => `
      <button ${opts.disabled ? 'disabled' : ''} onclick="${opts.disabled ? '' : `${onclick}; App.hideContextMenu();`}"
        style="display:flex;align-items:center;gap:8px;width:100%;padding:7px 12px;background:transparent;border:none;
        color:${opts.danger ? '#ef8773' : '#d6d6d6'};font-size:12.5px;text-align:left;cursor:${opts.disabled ? 'default' : 'pointer'};
        opacity:${opts.disabled ? 0.35 : 1};border-radius:6px;"
        onmouseover="if(!this.disabled)this.style.background='rgba(255,255,255,0.08)'" onmouseout="this.style.background='transparent'">
        <i class="ph ${icon}" style="width:14px;"></i>${label}
      </button>`;
    const divider = `<div style="height:1px;background:rgba(255,255,255,0.08);margin:4px 0;"></div>`;

    let html = '';
    if (hasSelection) {
      const allLocked = ids.every(id => findObject(id)?.locked);
      html += item(allLocked ? 'ph-lock-key-open' : 'ph-lock-key', allLocked ? '解除鎖定 (L)' : '鎖定物件 (L)', 'App.toggleLockSelected()');
      html += item('ph-lock-simple', '鎖定所有同類設備', 'App.lockSameType()');
      html += divider;
      html += item('ph-copy', '複製 (Ctrl+C)', 'App.copySelected()');
      html += item('ph-clipboard', '貼上 (Ctrl+V)', 'App.pasteClipboard()', { disabled: !hasClipboard });
      html += item('ph-copy-simple', '快速複製 (Ctrl+D)', 'App.duplicateSelected()');
      html += divider;
      html += item('ph-arrow-clockwise', '旋轉 90°(R)', 'App.rotateSelected()');
      html += item('ph-arrows-clockwise', '翻面 180°（正背面對調，Shift+R）', 'App.flipSelected()');
      html += item('ph-flip-horizontal', '水平鏡射', "App.mirrorSelected('h')");
      html += item('ph-flip-vertical', '垂直鏡射', "App.mirrorSelected('v')");
      if (ids.length > 1) {
        html += divider;
        html += item('ph-align-left', '靠左對齊', "App.alignSelected('left')");
        html += item('ph-align-right', '靠右對齊', "App.alignSelected('right')");
        html += item('ph-align-top', '靠上對齊', "App.alignSelected('top')");
        html += item('ph-align-bottom', '靠下對齊', "App.alignSelected('bottom')");
      }
      if (ids.length === 1 && first && !['dim', 'note', 'pipe'].includes(first.type)) {
        html += divider;
        html += item('ph-scissors', '建立剖面（長向＋短向）', `Section.createForObject('${first.id}'); App.switchTab('t2')`);
      }
      if (ids.length === 1 && first?.type === 'room') {
        html += divider;
        html += item('ph-chart-bar', '統計此房間', `App.showRoomStats('${first.id}')`);
      }
      html += divider;
      html += isGroup
        ? item('ph-selection-slash', '解散群組 (Ctrl+Shift+G)', 'App.ungroupSelected()')
        : item('ph-selection-plus', '建立群組 (Ctrl+G)', 'App.groupSelected()', { disabled: ids.length < 2 });
      if (ids.length === 2 && typeof MepDraw !== 'undefined' && MepDraw.canMerge(ids.map(findObject))) {
        html += item('ph-arrows-merge', '合併為同一條線', 'App.mergeSelectedMep()');
      }
      if (ids.length === 1 && typeof MepDraw !== 'undefined' && MepDraw.isTool(first?.type)) {
        html += item('ph-paint-brush', '套用屬性（格式刷）', `App.startFormatBrush('${first.id}')`);
      }
      if (typeof MepDraw !== 'undefined' && (
        (ids.length >= 2 && ids.every(id => ['rack', 'netrack'].includes(findObject(id)?.type))) ||
        (ids.length === 1 && first?.type === 'hot_contain')
      )) {
        html += item('ph-rows', '沿這排佈設…', 'App.layoutAlongRacksDialog()');
      }
      if (typeof ElevEdit !== 'undefined' && ids.some(id => ElevEdit.isLine(findObject(id)))) {
        html += divider;
        html += item('ph-arrows-vertical', '上移／下移高程…', 'App.shiftElevationDialog()');
        html += item('ph-align-center-vertical', '對齊高程到…', 'App.alignElevationDialog()');
        if (ids.length === 1 && ElevEdit.isLine(first)) {
          html += item('ph-selection-all', '選取同高程的線', `App.selectSameElevation('${first.id}')`);
          const crossOther = state.objects.find(o => ElevEdit.isLine(o) && String(o.id) !== String(first.id) && ElevEdit.findCrossing(first, o));
          if (crossOther) {
            html += item('ph-arrow-bend-right-up', '上翻／下翻避讓…', `App.crossoverOffsetDialog('${first.id}','${crossOther.id}')`);
          }
        }
      }
      html += divider;
      html += item('ph-arrow-line-up', '移到最前', 'App.bringToFront()');
      html += item('ph-arrow-line-down', '移到最後', 'App.sendToBack()');
      html += divider;
      html += item('ph-trash', '刪除 (Delete)', 'App.deleteSelected()', { danger: true });
    } else {
      html += item('ph-clipboard', '貼上 (Ctrl+V)', 'App.pasteClipboard()', { disabled: !hasClipboard });
      html += divider;
      html += item('ph-lock-simple', '選取所有鎖定物件', 'App.selectLocked()');
      html += item('ph-lock-simple-open', '全部解鎖', 'App.unlockAll()');
    }

    const menu = document.createElement('div');
    menu.id = 'ctx-menu';
    menu.style.cssText = `
      position:fixed; left:${screenX}px; top:${screenY}px; z-index:1000;
      background:#1f2021; border:1px solid #2a2b2c; border-radius:10px; padding:6px;
      box-shadow:0 12px 32px rgba(0,0,0,0.5); min-width:190px;
    `;
    menu.innerHTML = html;
    document.body.appendChild(menu);

    // 避免選單超出視窗邊界
    const rect = menu.getBoundingClientRect();
    if (rect.right > window.innerWidth) menu.style.left = `${Math.max(4, window.innerWidth - rect.width - 8)}px`;
    if (rect.bottom > window.innerHeight) menu.style.top = `${Math.max(4, window.innerHeight - rect.height - 8)}px`;

    // 點擊選單以外的地方就關閉（下一輪事件循環才綁定，避免這次的右鍵點擊立刻觸發關閉）
    setTimeout(() => document.addEventListener('click', hideContextMenu), 0);
  }

  // 移到最前/最後：state.objects 的陣列順序即繪製順序（後畫的在上層），
  // _hitTest 也是從陣列尾端往回找，所以「移到最前」＝搬到陣列尾端
  function bringToFront() {
    const ids = getSelectedIds();
    if (!ids.length) return;
    History.pushSnapshot('bring-to-front');
    const idSet = new Set(ids);
    const selected = state.objects.filter(o => idSet.has(o.id));
    const rest = state.objects.filter(o => !idSet.has(o.id));
    state.objects = [...rest, ...selected];
    _redraw();
  }

  function sendToBack() {
    const ids = getSelectedIds();
    if (!ids.length) return;
    History.pushSnapshot('send-to-back');
    const idSet = new Set(ids);
    const selected = state.objects.filter(o => idSet.has(o.id));
    const rest = state.objects.filter(o => !idSet.has(o.id));
    state.objects = [...selected, ...rest];
    _redraw();
  }

  // ── 快捷鍵總覽（P3-2） ─────────────────────────────
  function showShortcutHelp() {
    document.getElementById('shortcut-help-modal')?.remove();
    const groups = [
      { title: '專案', items: [['Ctrl+S', '儲存'], ['Ctrl+Shift+S', '另存新檔'], ['Ctrl+O', '開啟'], ['Ctrl+Z', '復原'], ['Ctrl+Shift+Z / Ctrl+Y', '重做']] },
      { title: '編輯', items: [['Ctrl+C / Ctrl+V', '複製 / 貼上'], ['Ctrl+D', '快速複製'], ['Ctrl+G / Ctrl+Shift+G', '建立群組 / 解散群組'], ['L / Ctrl+L', '鎖定 / 解鎖物件'], ['Delete / Backspace', '刪除'], ['R', '旋轉 90°']] },
      { title: '移動與工具', items: [['方向鍵', '微調位置（100mm）'], ['Shift+方向鍵', '微調位置（10mm）'], ['S', '切回選取工具'], ['C', '剖面線工具'], ['右鍵', '開啟情境選單'], ['Esc', '取消目前工具 / 關閉選單']] },
      { title: '其他', items: [['?', '顯示這個快捷鍵列表']] },
    ];
    const rows = groups.map(g => `
      <div style="margin-bottom:14px;">
        <div style="font-size:10px;color:#8c8c8c;font-weight:700;margin-bottom:6px;">${g.title}</div>
        ${g.items.map(([k, l]) => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid rgba(255,255,255,0.05);">
            <span style="font-size:12px;color:#cccccc;">${l}</span>
            <kbd style="font-variant-numeric:tabular-nums;font-size:11px;background:#2a2b2c;border:1px solid #3c3d3e;border-radius:5px;padding:2px 8px;color:#8cc4de;">${k}</kbd>
          </div>`).join('')}
      </div>`).join('');

    const modal = document.createElement('div');
    modal.id = 'shortcut-help-modal';
    modal.style.cssText = `
      position:fixed; inset:0; background:rgba(0,0,0,0.75); z-index:600;
      display:flex; align-items:center; justify-content:center; padding:16px;
      backdrop-filter: blur(8px);
    `;
    modal.innerHTML = `
      <div class="glass-panel" style="width:100%;max-width:420px;border-radius:16px;overflow:hidden;
        box-shadow:0 30px 60px rgba(0,0,0,0.8); border:1px solid rgba(255,255,255,0.1) !important;">
        <div style="padding:20px 24px;border-bottom:1px solid rgba(255,255,255,0.08);display:flex;justify-content:space-between;align-items:center;">
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="padding:8px;background:rgba(57,148,188,0.15);border:1px solid rgba(57,148,188,0.3);border-radius:8px;">
              <i class="ph-fill ph-keyboard" style="color:#4fa3cb;font-size:18px;"></i>
            </div>
            <div style="font-size:15px;font-weight:800;color:#e6e6e6;">快捷鍵總覽</div>
          </div>
          <button onclick="document.getElementById('shortcut-help-modal').remove()"
            style="padding:6px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.08);border-radius:8px;color:#a6a6a6;cursor:pointer;">
            <i class="ph ph-x"></i>
          </button>
        </div>
        <div style="padding:20px 24px;max-height:65vh;overflow-y:auto;">${rows}</div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  }

  function _onWheel(e) {
    _lastWheelTime = Date.now();
    e.preventDefault();

    // 拖曳物件/平移畫布中暫停縮放：縮放會改變 camX/camY，若此時正在拖曳物件，
    // 滑鼠按下當下換算出的偏移量（dragOffX/dragOffY）就會失準，
    // 下一次 mousemove 算出的新座標會跟物件原本位置差一大截，造成物件瞬間「跑掉」。
    if (isDragObj || isPanning) return;

    const { px, py } = _getPos(e);
    // 防呆：部分觸控板在慣性捲動尾聲會送出 clientX/clientY 皆為 0 的假滾輪事件，
    // 這種座標不可信——若拿它當縮放中心，畫面會瞬間跳到畫布正中央，
    // 看起來就像「東西跑掉了」。直接忽略這次事件即可，不影響下一個正常座標的滾輪事件。
    if (e.clientX === 0 && e.clientY === 0) return;

    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const newZoom = Math.max(BASE_ZOOM * 0.2, Math.min(BASE_ZOOM * 20, zoom * factor));
    camX = px - (px - camX) * (newZoom / zoom);
    camY = py - (py - camY) * (newZoom / zoom);
    zoom = newZoom;
    
    // 縮放時也同步更新 hover 座標，以避免 ghost preview 等位置延遲或偏移
    if (state.tool) {
      _hoverWorldPos = screenToWorld(px, py);
    }
    
    document.getElementById('status-zoom').textContent =
      `縮放: ${Math.round(zoom / BASE_ZOOM * 100)}%`;
    _redraw();
  }

  function _onKeyDown(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;

    if (e.key === 'Tab' && typeof MepDraw !== 'undefined' && MepDraw.isTool(state.tool)) {
      e.preventDefault();
      MepDraw.focusOptionsBar();
      return;
    }

    // ── Ctrl/Cmd 組合鍵：復原/重做/複製/貼上/快速複製/群組 ──
    // 統一在這裡處理並 return，避免同一個按鍵字母（例如 C）被下面的
    // 無修飾鍵單一按鍵工具快捷鍵（剖面線工具）重複觸發。
    if (e.ctrlKey || e.metaKey) {
      const key = e.key.toLowerCase();
      if (key === 'z') {
        e.preventDefault();
        if (!e.shiftKey && typeof MepDraw !== 'undefined' && MepDraw.isTool(state.tool) && MepDraw.getDraft()) {
          MepDraw.undoLastPoint();
          _redraw();
          return;
        }
        if (e.shiftKey) History.redo(); else History.undo();
        return;
      }
      if (key === 'y') { // Ctrl+Y：redo 的常見替代快捷鍵
        e.preventDefault();
        History.redo();
        return;
      }
      if (key === 'c') { e.preventDefault(); copySelected(); return; }
      if (key === 'v') { e.preventDefault(); pasteClipboard(); return; }
      if (key === 'd') { e.preventDefault(); duplicateSelected(); return; }
      if (key === 'l') { e.preventDefault(); toggleLockSelected(); return; }
      if (key === 'g') {
        e.preventDefault();
        if (e.shiftKey) ungroupSelected(); else groupSelected();
        return;
      }
    }

    // 管路/橋架/Busway 動態長度鍵盤輸入與 Backspace 刪上一點
    const mepDraft = (typeof MepDraw !== 'undefined' && MepDraw.isTool(state.tool)) ? MepDraw.getDraft() : null;
    if (mepDraft && mepDraft.points.length >= 1) {
      const curLen = MepDraw.getLenInput();
      if (/^[0-9.]$/.test(e.key)) {
        if (e.key === '.' && curLen.includes('.')) return;
        MepDraw.setLenInput(curLen + e.key);
        _redraw();
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        if (curLen.length > 0) MepDraw.setLenInput(curLen.slice(0, -1));
        else MepDraw.undoLastPoint();
        _redraw();
        return;
      }
    }

    if (e.key === 'Escape') {
      if (_rfPickTargetId) { _rfPickTargetId = null; canvas2d.style.cursor = 'default'; _buildPropPanel(); _redraw(); return; }
      if (_formatBrushSrc) { _formatBrushSrc = null; canvas2d.style.cursor = 'default'; _redraw(); return; }
      if (typeof MepDraw !== 'undefined' && MepDraw.getLenInput().length > 0) { MepDraw.setLenInput(''); _redraw(); return; }
      // 若在畫管路中途，Escape 只取消草稿，不退出工具
      if (mepDraft) { MepDraw.cancelDraft(); _redraw(); return; }
      setTool(null); setTool(null);
      hideContextMenu();
      document.getElementById('shortcut-help-modal')?.remove();
    }
    if (e.key === 'F3') { e.preventDefault(); toggleOsnap(); return; }
    if (e.key === 'F7') { e.preventDefault(); toggleGrid(); return; }
    if (e.key === 'F8') { e.preventDefault(); toggleOrtho(); return; }
    if (e.key === 'F9') { e.preventDefault(); toggleSnap(); return; }
    if ((e.key === 'PageUp' || e.key === 'PageDown') && typeof ElevEdit !== 'undefined' && ElevEdit.getActiveGrip()) {
      e.preventDefault();
      const stepMm = (e.shiftKey ? 10 : 100) * (e.key === 'PageUp' ? 1 : -1);
      if (ElevEdit.stepActiveGripElev(stepMm)) {
        _redraw();
        _buildPropPanel();
        if (activeTab === 't3') Render3D.build();
      }
      return;
    }
    if (e.key === 'F10') { e.preventDefault(); togglePolar(); return; }
    if (e.key === 'Enter') {
      if (mepDraft && mepDraft.points.length >= 1) {
        const curLen = MepDraw.getLenInput();
        const val = parseFloat(curLen);
        if (curLen && val > 0) {
          const last = mepDraft.points.at(-1);
          const snapRes = MepDraw.snapPoint(state.tool, last.x + 1000, last.y, { zoom, ortho: state.cad?.ortho, polar: state.cad?.polar });
          const ref = snapRes?.pt || { x: last.x + 1000, y: last.y };
          const dx = ref.x - last.x, dy = ref.y - last.y;
          const dist = Math.hypot(dx, dy);
          const ux = dist > 1 ? dx / dist : 1;
          const uy = dist > 1 ? dy / dist : 0;
          mepDraft.points.push({ x: Math.round(last.x + ux * val), y: Math.round(last.y + uy * val) });
          MepDraw.setLenInput('');
          _redraw();
          return;
        }
        if (mepDraft.points.length >= 2) {
          MepDraw.setLenInput('');
          _commitPipe(); _redraw(); return;
        }
      }
    }
    if (e.key === '?') { e.preventDefault(); showShortcutHelp(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected();
    if (e.key === 'z' && !e.ctrlKey && !e.metaKey) zoomToSelection();
    if (e.key === 'R' && e.shiftKey) flipSelected();
    else if (e.key === 'r' || e.key === 'R') rotateSelected();
    if (e.key === 'l' || e.key === 'L') toggleLockSelected();
    if (e.key === 's' || e.key === 'S') setTool(null);
    if (e.key === 'c' || e.key === 'C') setTool('cut');
    if (e.key === 'p' || e.key === 'P') setTool('pipe');
    if (e.key === 't' || e.key === 'T') setTool('cable_tray');
    if ((e.key === 'b' || e.key === 'B') && activeTab === 't1') setTool('busway');
    if ((e.key === 'd' || e.key === 'D') && activeTab === 't1') setTool('duct');
    if (e.key === 'u' || e.key === 'U') { e.preventDefault(); toggleUnderlay(); return; }


    const nudgeIds = getSelectedIds();
    if (nudgeIds.length && ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) {
      const objs = nudgeIds.map(findObject).filter(Boolean);
      const lockedN = objs.filter(isObjectLocked).length;
      if (lockedN) {
        _lockHint(lockedN === objs.length ? '選取的物件已鎖定，無法移動' : `選取中有 ${lockedN} 個鎖定物件，整批無法移動`);
        e.preventDefault();
        return;
      }
      History.pushSnapshot('nudge');
      const step = e.shiftKey ? 10 : 100; // 1 格＝100mm，Shift＝10mm 微調
      objs.forEach(obj => {
        if (e.key === 'ArrowUp')    obj.y -= step;
        if (e.key === 'ArrowDown')  obj.y += step;
        if (e.key === 'ArrowLeft') obj.x -= step;
        if (e.key === 'ArrowRight') obj.x += step;
      });
      _redraw();
      e.preventDefault();
      return;
    }
  }

  // ── 完成管路／電纜橋架／Busway 草稿，建立物件 ───────────────────
  function _commitPipe() {
    if (typeof MepDraw === 'undefined') return;
    MepDraw.commit({
      zoom,
      onCommitted: obj => { _selectObj(obj.id); _buildPropPanel(); },
    });
  }

  // ── Hit Test ─────────────────────────────────────
  function _hitTest(xMm, yMm) {
    // 兩輪判定：第一輪先測實體設備／管線／標註，第二輪才測房間邊框
    // 避免房間內部或邊框重疊處搶先攔截設備點擊
    for (let i = state.objects.length - 1; i >= 0; i--) {
      const o = state.objects[i];
      if (o.type === 'room') continue; // 房間留到第二輪

      const objFloor = o.floor != null ? String(o.floor) : String(state.floors[0]?.id ?? 0);
      if (objFloor !== String(state.currentFloor)) continue;

      // 管路／電纜橋架／Busway／風管：對折線每一段做點到線段距離判斷
      if ((o.type === 'pipe' || o.type === 'cable_tray' || o.type === 'busway' || o.type === 'duct') && Array.isArray(o.points) && o.points.length >= 2) {
        if (typeof ElevEdit !== 'undefined' && !ElevEdit.isInViewRange(o)) continue;
        const clickR = (o.type === 'cable_tray' || o.type === 'busway' || o.type === 'duct')
          ? Math.max(((o.type === 'duct' && o.shape === 'round' ? (o.diamMm || 400) : (o.widthMm || (o.type === 'busway' ? 200 : o.type === 'duct' ? 800 : 600)))) / 2, 10 / zoom)
          : Math.max(8, (o.lineWidth || 3) * 2) / zoom;
        for (let s = 0; s < o.points.length - 1; s++) {
          const a = o.points[s], b = o.points[s + 1];
          const abx = b.x - a.x, aby = b.y - a.y;
          const len2 = abx * abx + aby * aby;
          if (len2 === 0) continue;
          const t = Math.max(0, Math.min(1, ((xMm - a.x) * abx + (yMm - a.y) * aby) / len2));
          const nearX = a.x + t * abx, nearY = a.y + t * aby;
          if (Math.hypot(xMm - nearX, yMm - nearY) < clickR) return o;
        }
        continue;
      }

      const dx = xMm - o.x;
      const dy = yMm - o.y;
      const rad = -o.rot * Math.PI / 180;
      const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
      // dim 幾乎是零厚度的一條線，給一個最小可點擊帶寬，否則滑鼠幾乎點不到
      const hitD = (o.type === 'dim') ? Math.max(o.d, 200) : o.d;
      if (Math.abs(rx) <= o.w / 2 && Math.abs(ry) <= hitD / 2) return o;
    }

    // 第二輪：房間（room）只有滑鼠點在邊框四邊附近時才算選中；點內部中央區域不選中
    for (let i = state.objects.length - 1; i >= 0; i--) {
      const o = state.objects[i];
      if (o.type !== 'room') continue;

      const objFloor = o.floor != null ? String(o.floor) : String(state.floors[0]?.id ?? 0);
      if (objFloor !== String(state.currentFloor)) continue;

      const dx = xMm - o.x;
      const dy = yMm - o.y;
      const rad = -o.rot * Math.PI / 180;
      const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ry = dx * Math.sin(rad) + dy * Math.cos(rad);

      const threshold = Math.max(300, 16 / zoom); // 世界座標約 300mm 或螢幕上 16px
      const insideOuterX = Math.abs(rx) <= (o.w / 2 + threshold);
      const insideOuterY = Math.abs(ry) <= (o.d / 2 + threshold);
      if (!insideOuterX || !insideOuterY) continue;

      const nearEdgeX = Math.abs(Math.abs(rx) - o.w / 2) <= threshold;
      const nearEdgeY = Math.abs(Math.abs(ry) - o.d / 2) <= threshold;
      if (nearEdgeX || nearEdgeY) return o;
    }

    return null;
  }


  // 取得物件所屬群組的所有成員 id（未分組則只回傳自己）
  function _groupMembers(id) {
    const obj = findObject(id);
    if (!obj || obj.groupId == null) return [id];
    return state.objects.filter(o => o.groupId === obj.groupId).map(o => o.id);
  }

  // 單選（取代目前選取）；若物件屬於群組，整個群組一起選取
  function _selectObj(id) {
    selectObjects(id == null ? [] : _groupMembers(id));
    _buildPropPanel();
    _redraw();
  }

  // Shift/Ctrl 點擊：把物件（或其群組）整批加入或移出目前選取
  function _toggleSelectObj(id) {
    const ids = _groupMembers(id);
    const allIn = ids.every(isSelected);
    ids.forEach(i => {
      if (allIn && isSelected(i)) toggleInSelection(i);
      if (!allIn && !isSelected(i)) toggleInSelection(i);
    });
    _buildPropPanel();
  }

  // ── 右側面板分頁切換：屬性 / 圖層（P2-5） ──────────────
  function switchPanelTab(tab) {
    _panelTab = tab;
    document.getElementById('panel-tab-prop')?.classList.toggle('active', tab === 'prop');
    document.getElementById('panel-tab-layers')?.classList.toggle('active', tab === 'layers');
    _buildPropPanel();
  }

  function toggleLayerVisible(cat) {
    layerState[cat] = layerState[cat] || { visible: true, locked: false };
    layerState[cat].visible = !layerState[cat].visible;
    _buildPropPanel();
    _redraw();
  }

  function toggleLayerLocked(cat) {
    layerState[cat] = layerState[cat] || { visible: true, locked: false };
    layerState[cat].locked = !layerState[cat].locked;
    _buildPropPanel();
  }

  function getLayerState() { return layerState; }
  function setLayerState(data) { layerState = data && typeof data === 'object' ? data : {}; }

  // 場地設計上限（樓板荷重、白區功率密度）：存在 scene 物件上，隨專案存讀
  // （formatVersion 5 起寫入 scene，見 project.js _buildProjectFile）
  async function setFloorLoadLimit() {
    const r = await Dialog.form({
      title: '場地設計上限',
      fields: [
        { key: 'load', label: '樓板荷重上限', type: 'number', value: scene.floorLoadLimitKnM2 ?? 12, min: 0.1, step: 0.5, suffix: 'kN/m²' },
        { key: 'dens', label: '白區功率密度上限', type: 'number', value: scene.whitespacePowerDensityLimitKwM2 ?? 30, min: 0.1, step: 1, suffix: 'kW/m²' },
      ],
    });
    if (!r) return;
    scene.floorLoadLimitKnM2 = r.load;
    scene.whitespacePowerDensityLimitKwM2 = r.dens;
    if (typeof ProjectManager !== 'undefined') ProjectManager.markDirty();
    _buildPropPanel();
    _redraw();
    Toast.show('場地設計上限已更新', 'success');
  }

  function _buildLayersPanel() {
    const panel = document.getElementById('panel-content');
    const titleEl = document.getElementById('panel-title');
    titleEl.textContent = '圖層';

    const countByCat = {};
    state.objects.forEach(o => {
      const cat = getObjDef(o.type)?.category || 'mechanical';
      countByCat[cat] = (countByCat[cat] || 0) + 1;
    });

    const rows = Library.CATEGORY_ORDER
      .filter(cat => countByCat[cat] > 0)
      .map(cat => {
        const st = layerState[cat] || { visible: true, locked: false };
        return `
          <div class="prop-row" style="justify-content:space-between;">
            <span class="prop-label">${Library.categoryLabel(cat)}（${countByCat[cat]}）</span>
            <div style="display:flex;gap:6px;">
              <button onclick="App.toggleLayerVisible('${cat}')" title="顯示/隱藏此圖層"
                style="padding:4px 7px;background:${st.visible !== false ? 'rgba(255,255,255,0.06)' : 'rgba(239,68,68,0.15)'};border:1px solid ${st.visible !== false ? '#3c3d3e' : '#7f1d1d'};border-radius:6px;color:${st.visible !== false ? '#a6a6a6' : '#ef8773'};cursor:pointer;">
                <i class="ph ${st.visible !== false ? 'ph-eye' : 'ph-eye-slash'}"></i>
              </button>
              <button onclick="App.toggleLayerLocked('${cat}')" title="鎖定/解鎖此圖層（鎖定後不可選取/拖曳）"
                style="padding:4px 7px;background:${st.locked ? 'rgba(250,204,21,0.15)' : 'rgba(255,255,255,0.06)'};border:1px solid ${st.locked ? '#a16207' : '#3c3d3e'};border-radius:6px;color:${st.locked ? '#e0b97f' : '#a6a6a6'};cursor:pointer;">
                <i class="ph ${st.locked ? 'ph-lock-simple' : 'ph-lock-simple-open'}"></i>
              </button>
            </div>
          </div>`;
      }).join('');

    const elevHtml = (typeof ElevEdit !== 'undefined') ? (() => {
      const vs = ElevEdit.getViewState();
      return `<div class="prop-group">
        <div class="prop-group-title"><i class="ph ph-arrows-vertical"></i> 高程顯示與預設層</div>
        <label class="prop-row" style="justify-content:space-between;cursor:pointer;">
          <span class="prop-label">顯示節點高程 (▽)</span>
          <input type="checkbox" ${vs.showNodeElev ? 'checked' : ''} onchange="App.toggleElevViewOpt('showNodeElev', this.checked)">
        </label>
        <label class="prop-row" style="justify-content:space-between;cursor:pointer;">
          <span class="prop-label">依高程著色</span>
          <input type="checkbox" ${vs.colorByElev ? 'checked' : ''} onchange="App.toggleElevViewOpt('colorByElev', this.checked)">
        </label>
        <button onclick="App.editElevPresetsDialog()" class="panel-link-btn"><i class="ph ph-sliders"></i> 設定高程預設層…</button>
      </div>`;
    })() : '';

    const pedHtml = (typeof Render3D !== 'undefined' && Render3D.getShowPedestals) ? `
      <div class="prop-group">
        <div class="prop-group-title"><i class="ph ph-grid-four"></i> 高架地板</div>
        <label class="prop-row" style="justify-content:space-between;cursor:pointer;">
          <span class="prop-label">3D 顯示基座（示意）</span>
          <input type="checkbox" ${Render3D.getShowPedestals() ? 'checked' : ''} onchange="App.toggleShowPedestals(this.checked)">
        </label>
        <label class="prop-row" style="justify-content:space-between;cursor:pointer;">
          <span class="prop-label">顯示地板下管線</span>
          <input type="checkbox" ${_showSubfloorPipes ? 'checked' : ''} onchange="App.setShowSubfloorPipes(this.checked)">
        </label>
        <div class="prop-row" style="justify-content:space-between;">
          <span class="prop-label">高程基準</span>
          <select class="prop-select" style="width:auto;" onchange="App.setElevDisplayRef(this.value)">
            <option value="SL" ${_elevDisplayRef === 'SL' ? 'selected' : ''}>SL (結構樓板)</option>
            <option value="FL" ${_elevDisplayRef === 'FL' ? 'selected' : ''}>FL (完成面)</option>
          </select>
        </div>
      </div>` : '';

    panel.innerHTML = `<div class="prop-group">
      <div class="prop-group-title">依分類顯示/鎖定</div>
      ${rows || '<p class="empty-hint">目前場景沒有物件</p>'}
    </div>${pedHtml}${elevHtml}`;
  }

  /** 產生右側面板的「樓層管理」HTML */
  function _buildFloorPanelHTML() {
    const floors = state.floors;
    const cur = state.currentFloor;

    const floorRows = floors.map(f => {
      const isActive = String(f.id) === String(cur);
      return `
        <div class="floor-row${isActive ? ' floor-row--active' : ''}"
             onclick="App.setCurrentFloor(${f.id})" id="floor-row-${f.id}">
          <span class="floor-row__dot${isActive ? ' floor-row__dot--on' : ''}"></span>
          <span class="floor-row__name">${_esc(f.name)}</span>
          <span class="floor-row__ht">${(f.roomHeightMm ?? 3000) + (f.plenumHeightMm ?? 2400)} mm</span>
          <span class="floor-row__actions">
            <button title="編輯樓層" onclick="event.stopPropagation(); App.editFloorDialog(${f.id})"
              style="background:none;border:none;cursor:pointer;color:#a6a6a6;padding:2px 4px;font-size:13px;"><i class="ph ph-pencil-simple"></i></button>
            <button title="刪除樓層" onclick="event.stopPropagation(); App.removeFloor(${f.id})"
              style="background:none;border:none;cursor:pointer;color:#ef8773;padding:2px 4px;font-size:13px;"><i class="ph ph-x"></i></button>
          </span>
        </div>`;
    }).join('');

    const curFloor = floors.find(f => String(f.id) === String(cur));

    return `
      <div class="prop-group" style="margin-bottom:0">
        <div class="prop-group-title">
          <i class="ph ph-stack"></i> 樓層
          <span style="margin-left:auto;font-weight:400;color:var(--fg-muted);">目前：${curFloor ? _esc(curFloor.name) : '—'}</span>
        </div>

        <div id="floor-list" style="display:flex;flex-direction:column;gap:1px;margin:0 0 8px;">
          ${floorRows}
        </div>

        <button onclick="App.addFloor()" class="panel-link-btn">
          <i class="ph ph-plus"></i> 新增樓層
        </button>

        ${floors.length > 1 ? `
        <div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px;padding:4px 0;border-top:1px solid rgba(255,255,255,0.06);">
          <span style="font-size:12px;color:var(--fg-muted);display:flex;align-items:center;gap:4px;">
            <i class="ph ph-eye"></i> 樓下底圖 (U)
          </span>
          <button class="sec-mode-btn ${state.underlay !== false ? 'active' : ''}" style="height:22px;padding:0 8px;font-size:11px;"
            onclick="App.toggleUnderlay()" title="在非最低樓層顯示樓下一層的幽靈參照底圖（快捷鍵 U）">
            ${state.underlay !== false ? '已開啟' : '已關閉'}
          </button>
        </div>` : ''}
      </div>

      <div class="prop-group">
        <div class="prop-group-title"><i class="ph ph-ruler"></i> 場地</div>
        <div class="prop-row"><span class="prop-label">尺寸</span><span class="prop-value" id="panel-scene-size">${(scene.lengthMm / 1000).toFixed(1)} × ${(scene.widthMm / 1000).toFixed(1)} m</span></div>
        <div class="prop-row"><span class="prop-label">樓板荷重上限</span><span class="prop-value">${scene.floorLoadLimitKnM2 ?? 12} kN/m²</span></div>
        <div class="prop-row"><span class="prop-label">白區功率密度上限</span><span class="prop-value">${scene.whitespacePowerDensityLimitKwM2 ?? 30} kW/m²</span></div>
        <button onclick="App.setFloorLoadLimit()" class="panel-link-btn"><i class="ph ph-pencil-simple"></i> 修改上限</button>
      </div>

      <style>
        .floor-row{display:flex;align-items:center;gap:8px;height:28px;padding:0 6px;border-radius:2px;cursor:pointer;border:1px solid transparent;}
        .floor-row:hover{background:var(--hover);}
        .floor-row--active{background:rgba(57,148,188,0.22);border-color:var(--accent);}
        .floor-row__dot{width:6px;height:6px;border-radius:50%;background:transparent;border:1px solid var(--fg-muted);flex-shrink:0;}
        .floor-row__dot--on{background:var(--accent);border-color:var(--accent);}
        .floor-row__name{flex:1;font-size:13px;color:var(--fg-strong);}
        .floor-row__ht{font-size:12px;color:var(--fg-muted);font-variant-numeric:tabular-nums;}
        .floor-row__actions{display:flex;opacity:0;transition:opacity .15s;}
        .floor-row:hover .floor-row__actions{opacity:1;}
      </style>`;
  }

  function _esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  /** 切換目前編輯的樓層 */
  function setCurrentFloor(id) {
    if (isZooming()) return;
    const numId = parseInt(id, 10);
    if (state.floors.some(f => String(f.id) === String(id))) {
      clearSelection();
      state.currentFloor = numId;
      _buildPropPanel();
      _redraw();
      // CFD/3D 引擎讀的是 #h_room/#h_upper 隱藏欄位（見 section.js），切樓層
      // 時同步一次，避免使用者沒開過「剖面 Section」分頁就直接進 3D/CFD
      // 分頁，讀到還停在別層樓的舊高度。
      if (typeof Section !== 'undefined') Section.syncCurrentFloorHeights();
      if (activeTab === 't3') Render3D.build();
    }
  }

  // 樓層名稱＋兩段高度的共用表單
  function _floorForm(title, f) {
    return Dialog.form({
      title,
      fields: [
        { key: 'name', label: '樓層名稱', value: f.name, required: true },
        { key: 'room', label: '主機房淨高', type: 'number', value: f.roomHeightMm, min: 1, step: 100, suffix: 'mm' },
        { key: 'plenum', label: '天花板夾層高度', type: 'number', value: f.plenumHeightMm, min: 0, step: 100, suffix: 'mm' },
      ],
    });
  }

  /** 新增樓層（對話框詢問名稱與主機房淨高／天花板夾層高度） */
  async function addFloor() {
    if (isZooming()) return;
    const r = await _floorForm('新增樓層', { name: `${state.floors.length + 1}F`, roomHeightMm: 3000, plenumHeightMm: 2400 });
    if (!r) return;
    const name = r.name;
    const roomHeightMm = Math.round(r.room);
    const plenumHeightMm = Math.round(r.plenum);

    // 產生不重複的整數 id
    const newId = Math.max(0, ...state.floors.map(f => parseInt(f.id, 10))) + 1;
    History.pushSnapshot('add-floor');
    state.floors.push({ id: newId, name: name.trim(), roomHeightMm, plenumHeightMm });
    state.currentFloor = newId;
    _buildPropPanel();
    _redraw();
    Toast.show(`已新增樓層「${name.trim()}」`, 'success');
  }

  /** 刪除樓層（詢問處置其上的物件） */
  async function removeFloor(id) {
    if (isZooming()) return;
    if (state.floors.length <= 1) { Toast.show('至少需要保留一個樓層', 'error'); return; }
    const floor = state.floors.find(f => String(f.id) === String(id));
    if (!floor) return;
    const onFloor = state.objects.filter(o => String(o.floor) === String(id));
    let action = 'move';
    if (onFloor.length > 0) {
      const ans = await Dialog.confirm({
        title: `刪除樓層「${floor.name}」`,
        message: `這個樓層上有 ${onFloor.length} 個物件，刪除後會移到其他樓層。`,
        okText: '刪除樓層', danger: true,
      });
      if (!ans) return;
    }
    History.pushSnapshot('remove-floor');
    // 把物件移到 floor 0（1F）
    const fallbackId = state.floors.find(f => String(f.id) !== String(id))?.id ?? 0;
    state.objects.forEach(o => { if (String(o.floor) === String(id)) o.floor = fallbackId; });
    state.floors = state.floors.filter(f => String(f.id) !== String(id));
    if (String(state.currentFloor) === String(id)) state.currentFloor = fallbackId;
    _buildPropPanel();
    _redraw();
    if (activeTab === 't3') Render3D.build();
    Toast.show(`已刪除樓層「${floor.name}」`, 'info');
  }

  /** 跳出編輯對話框，修改樓層名稱與主機房淨高／天花板夾層高度 */
  async function editFloorDialog(id) {
    if (isZooming()) return;
    const floor = state.floors.find(f => String(f.id) === String(id));
    if (!floor) return;
    const r = await _floorForm('編輯樓層', { name: floor.name, roomHeightMm: floor.roomHeightMm ?? 3000, plenumHeightMm: floor.plenumHeightMm ?? 2400 });
    if (!r) return;
    const roomHeightMm = Math.round(r.room);
    const plenumHeightMm = Math.round(r.plenum);
    History.pushSnapshot('edit-floor');
    floor.name = r.name || floor.name;
    floor.roomHeightMm = roomHeightMm;
    floor.plenumHeightMm = plenumHeightMm;
    _buildPropPanel();
    _redraw();
    if (activeTab === 't3') Render3D.build();
    Section.render();
  }

  // ── 屬性面板 ──────────────────────────────────────────────────────────
  function _buildPropPanel() {
    _buildPropPanelInner();
    _applyLockToPanel();
    _appendPipeLinks();
  }

  // 管線屬性面板：顯示兩端接到哪台設備，可解除或重新偵測
  function _appendPipeLinks() {
    if (_panelTab !== 'prop') return;
    const ids = getSelectedIds();
    const p = ids.length === 1 ? findObject(ids[0]) : null;
    if (!p || p.type !== 'pipe') return;
    const panel = document.getElementById('panel-content');
    const row = (name, ref) => {
      const o = ref ? findObject(ref.objId) : null;
      const c = o ? objConnectors(o)[ref.idx] : null;
      return `<div class="prop-row"><span class="prop-label">${name}</span><span class="prop-value">${o ? `${_esc(o.label || o.type)}・${_esc(c?.label || '')}` : '<span style="color:var(--fg-muted)">未連接</span>'}</span></div>`;
    };
    const div = document.createElement('div');
    div.className = 'prop-group';
    div.innerHTML = `<div class="prop-group-title"><i class="ph ph-plugs-connected"></i> 連接</div>
      ${row('起點', p.startRef)}${row('終點', p.endRef)}
      <button class="panel-link-btn" onclick="App.reattachPipe('${p.id}')"><i class="ph ph-magnet-straight"></i> 重新偵測端點連接</button>
      ${(p.startRef || p.endRef) ? `<button class="panel-link-btn" onclick="App.detachPipe('${p.id}')"><i class="ph ph-plugs"></i> 解除連接</button>` : ''}`;
    panel.appendChild(div);
  }

  function detachPipe(id) {
    const p = findObject(id); if (!p) return;
    History.pushSnapshot('pipe-detach');
    delete p.startRef; delete p.endRef;
    _buildPropPanel(); _redraw();
  }
  function reattachPipe(id) {
    const p = findObject(id); if (!p) return;
    History.pushSnapshot('pipe-attach');
    attachPipeEnds(p, Math.max(150, 14 / zoom));
    Toast.show((p.startRef || p.endRef) ? '已重新連接端點' : '端點附近沒有接管點（容許距離 150 mm 或畫面 14 px）', 'info');
    _buildPropPanel(); _redraw();
    if (activeTab === 't3') Render3D.build();
  }

  // 面板建好後，把鎖定物件的幾何欄位設為唯讀，並在頂端加一行說明
  function _applyLockToPanel() {
    if (_panelTab !== 'prop') return;
    const panel = document.getElementById('panel-content');
    const objs = getSelectedIds().map(findObject).filter(Boolean);
    if (!panel || !objs.length) return;
    const locked = objs.filter(isObjectLocked);
    if (!locked.length) return;
    const allLocked = locked.length === objs.length;
    panel.querySelectorAll('input, select, textarea').forEach(el => {
      const m = (el.getAttribute('onchange') || '').match(/updateProp(Batch)?\((?:'[^']*'|[^,]+),\s*'(\w+)'/);
      if (!m || !LOCKED_GEOM_KEYS.has(m[2])) return;
      if (m[1] && !allLocked) return; // 多選時只要有未鎖定的，就讓它可改（鎖定的會被略過）
      el.disabled = true;
      el.title = '已鎖定，不可修改';
      el.classList.add('prop-locked');
    });
    const note = document.createElement('div');
    note.className = 'lock-note';
    note.textContent = allLocked
      ? (objs.length > 1 ? `${objs.length} 個物件都已鎖定：位置、尺寸、角度不可修改，也不能刪除。` : '已鎖定：位置、尺寸、角度不可修改，也不能刪除。按 L 解鎖。')
      : `選取中有 ${locked.length} 個鎖定物件，修改位置或尺寸時會略過它們。`;
    panel.prepend(note);
  }

  function _buildPropPanelInner() {
    const panel = document.getElementById('panel-content');
    const titleEl = document.getElementById('panel-title');

    if (_panelTab === 'layers') {
      _buildLayersPanel();
      return;
    }

    // 防呆：state.objects 被整批換掉（例如 AI Layout/範本重新產生佈局）但
    // selectedIds 沒有跟著清空時，濾掉已經不存在的殘留 id，避免下面的單選/
    // 多選面板拿到指向不存在物件的 id 而壞掉（_buildMultiPropPanel 對空陣列
    // 取 objs[0] 會直接噴錯）
    const ids = getSelectedIds().filter(id => findObject(id));

    if (ids.length > 1) {
      _buildMultiPropPanel(ids);
      return;
    }

    const obj = ids.length === 1 ? findObject(ids[0]) : null;

    if (!obj) {
      titleEl.textContent = '專案';
      panel.innerHTML = _buildFloorPanelHTML();
      return;
    }

    const def = getObjDef(obj.type);
    titleEl.textContent = def ? def.label : obj.type;

    let html = '';
    if (typeof EquipTypes !== 'undefined') {
      const catTypes = EquipTypes.getTypesForCategory(obj.type);
      if (catTypes.length || obj.typeId) {
        const modified = obj.typeId && EquipTypes.isInstanceModified(obj);
        const typeOpts = [
          `<option value="">（自訂 / 未綁定）</option>`,
          ...catTypes.map(t => `<option value="${t.id}" ${String(obj.typeId || '') === String(t.id) ? 'selected' : ''}>${t.code} - ${t.name}</option>`),
        ].join('');
        html += `<div class="prop-group">
          <div class="prop-group-title">專案型號</div>
          <div class="prop-row">
            <span class="prop-label">型號</span>
            <select class="prop-input" onchange="EquipTypes.setInstanceType('${obj.id}', this.value)">${typeOpts}</select>
          </div>
          ${modified ? `
            <div class="prop-row" style="justify-content:space-between;align-items:center;">
              <span style="color:#f59e0b;font-size:11px;font-weight:600;">（已修改）</span>
              <button type="button" onclick="EquipTypes.revertInstanceToType('${obj.id}')" style="padding:2px 8px;background:#1e293b;color:#38bdf8;border:1px solid #0284c7;border-radius:4px;cursor:pointer;font-size:11px;">還原成型號數值</button>
            </div>` : ''}
        </div>`;
      }
    }
    // 若設備的 props 裡已有 w/d/h 自訂欄位，通用「長/深/高」行就不重複顯示
    const propsHasW = def && def.props.some(p => p.key === 'w');
    const propsHasD = def && def.props.some(p => p.key === 'd');
    const propsHasH = def && def.props.some(p => p.key === 'h');
    const hasBoxHeight = obj.h != null && obj.type !== 'dim' && obj.type !== 'pipe' && obj.type !== 'note' && obj.type !== 'zone';
    html += `<div class="prop-group">
      <div class="prop-group-title">位置與尺寸</div>
      <div class="prop-row">
        <span class="prop-label">X 位置</span>
        <span class="prop-value">${formatLength(obj.x)}</span>
      </div>
      <div class="prop-row">
        <span class="prop-label">Y 位置</span>
        <span class="prop-value">${formatLength(obj.y)}</span>
      </div>
      ${propsHasW ? '' : `<div class="prop-row">
        <span class="prop-label">長 (W)</span>
        <input class="prop-input" type="number" value="${obj.w}"
          onchange="App.updateProp('${obj.id}','w',+this.value)" step="100">
      </div>`}
      ${propsHasD ? '' : `<div class="prop-row">
        <span class="prop-label">深 (D)</span>
        <input class="prop-input" type="number" value="${obj.d}"
          onchange="App.updateProp('${obj.id}','d',+this.value)" step="100">
      </div>`}
      ${propsHasH || !hasBoxHeight ? '' : `<div class="prop-row">
        <span class="prop-label">高 (H)</span>
        <input class="prop-input" type="number" value="${obj.h}"
          onchange="App.updateProp('${obj.id}','h',+this.value)" step="100">
      </div>`}
      <div class="prop-row">
        <span class="prop-label">旋轉</span>
        <span class="prop-value">${obj.rot}°</span>
      </div>
    </div>`;

    if (def && def.props.length > 0) {
      html += `<div class="prop-group"><div class="prop-group-title">設備屬性</div>`;
      if (obj.type === 'busduct') {
        html += `<div class="lock-note" style="margin-bottom:8px;">舊版走線架，建議改用 Cable Tray／Busway</div>`;
      }
      def.props.forEach(p => {
        html += `<div class="prop-row"><span class="prop-label">${p.label}</span>`;
        if (p.type === 'select') {
          html += `<select class="prop-select"
            onchange="App.updateProp('${obj.id}','${p.key}',this.value)">
            ${p.options.filter(op => !op.deprecated || obj[p.key] === op.v).map(op =>
              `<option value="${op.v}" ${obj[p.key] === op.v ? 'selected' : ''}>${op.l}</option>`
            ).join('')}
          </select>`;
        } else if (p.type === 'number') {
          const isLineElev = p.key === 'elevation' && ['pipe', 'cable_tray', 'busway', 'duct'].includes(obj.type);
          const elevRange = isLineElev && typeof lineElevRange === 'function' ? lineElevRange(obj) : null;
          const rawNum = elevRange ? elevRange.start : (obj[p.key] !== undefined ? obj[p.key] : p.default);
          const isElevField = p.key === 'elevation';
          const rfOff = isElevField ? _rfOffsetForElev(obj) : 0;
          const dispNum = (rawNum == null) ? '' : (isElevField && _elevDisplayRef === 'FL' ? (rawNum - rfOff) : rawNum);
          const ph = p.placeholder ? `placeholder="${p.placeholder}"` : '';
          if (isElevField) {
            html += `<input class="prop-input" type="number" value="${dispNum}" ${ph}
              step="${p.step ?? 100}"
              onchange="App.updateElevFromDisplay('${obj.id}',this.value)">
              <button type="button" onclick="App.setElevDisplayRef('${_elevDisplayRef === 'SL' ? 'FL' : 'SL'}')"
                title="切換高程基準 SL (結構板) / FL (高架完成面)"
                style="margin-left:4px;padding:2px 5px;font-size:10px;background:#1e293b;color:#38bdf8;border:1px solid #334155;border-radius:3px;cursor:pointer;">${_elevDisplayRef}</button>`;
          } else {
            html += `<input class="prop-input" type="number" value="${dispNum}" ${ph}
              min="${p.min ?? ''}" max="${p.max ?? ''}" step="${p.step ?? 1}"
              onchange="App.updateProp('${obj.id}','${p.key}',this.value===''?null:+this.value)">`;
          }
          if (elevRange && elevRange.hasRiser) {
            const dMin = _elevDisplayRef === 'FL' ? elevRange.min - rfOff : elevRange.min;
            const dMax = _elevDisplayRef === 'FL' ? elevRange.max - rfOff : elevRange.max;
            html += `<span style="font-size:11px;color:#9ca3af;margin-left:4px;">（${(dMin / 1000).toFixed(2)}～${(dMax / 1000).toFixed(2)} m，有升降）</span>`;
          }
        } else if (p.type === 'textarea') {
          html += `<textarea class="prop-input" style="width:140px;height:50px;resize:vertical;font-family:inherit;"
            onchange="App.updateProp('${obj.id}','${p.key}',this.value)">${obj[p.key] ?? p.default ?? ''}</textarea>`;
        } else if (p.type === 'color') {
          html += `<input class="prop-input" type="color" value="${obj[p.key] ?? p.default}"
            onchange="App.updateProp('${obj.id}','${p.key}',this.value)" style="width:52px;height:26px;padding:2px;">`;
        } else {
          html += `<input class="prop-input" type="text" value="${obj[p.key] ?? p.default}"
            onchange="App.updateProp('${obj.id}','${p.key}',this.value)" style="width:120px">`;
        }
        html += `</div>`;
      });
      html += `</div>`;
    }

    // 高架地板：點選房間／貨櫃邊框套用（或下拉選單備用）
    if (obj.type === 'raised_floor') {
      const targets = state.objects.filter(r => r.type === 'room' || r.type === 'container20' || r.type === 'container40');
      const picking = (_rfPickTargetId === obj.id);
      if (targets.length) {
        html += `<div class="prop-group"><div class="prop-group-title">套用房間／貨櫃範圍</div>
          <button type="button" onclick="App.startPickRaisedFloorTarget('${obj.id}')" class="panel-link-btn"
            style="width:100%;margin-bottom:6px;background:${picking ? '#0e7490' : ''};color:${picking ? '#ecfeff' : ''};border-color:${picking ? '#22d3ee' : ''};">
            <i class="ph ph-crosshair"></i> ${picking ? '請點選房間或貨櫃邊框…（Esc 取消）' : '點選房間／貨櫃邊框套用'}
          </button>
          <div class="prop-row" style="gap:6px;">
            <select id="rf-align-room-${obj.id}" class="prop-select" style="flex:1;">
              ${targets.map(r => {
                const tag = r.type === 'room' ? '房間' : '貨櫃';
                const nm = r.name || r.label || tag;
                return `<option value="${r.id}">[${tag}] ${nm} (${(r.w/1000).toFixed(1)}×${(r.d/1000).toFixed(1)}m)</option>`;
              }).join('')}
            </select>
            <button type="button" onclick="App.alignRaisedFloorToRoom('${obj.id}', document.getElementById('rf-align-room-${obj.id}').value)"
              style="padding:4px 8px;background:#0e7490;color:#ecfeff;border:none;border-radius:4px;cursor:pointer;font-size:11px;">套用</button>
          </div></div>`;
      }
    }

    // 出風地板：整排鋪設
    if (obj.type === 'perf_tile') {
      html += `<div class="prop-group"><div class="prop-group-title">批次鋪設</div>
        <button type="button" onclick="App.arrayPerfTileRow('${obj.id}')" class="panel-link-btn">
          <i class="ph ph-stack"></i> 整排鋪設出風地板…
        </button></div>`;
    }

    // 設備位於高架地板內：自動墊高開關（F2）
    if (typeof getRaisedFloorAt === 'function' && typeof NO_RAISED_FLOOR_ELEV_TYPES !== 'undefined' && !NO_RAISED_FLOOR_ELEV_TYPES.has(obj.type)) {
      const rf = getRaisedFloorAt(obj, state.objects);
      if (rf) {
        const onRf = obj.onRaisedFloor !== false;
        const hTxt = (rf.heightMm > 0) ? `FL +${rf.heightMm} mm` : '⚠ 高架地板高度未輸入';
        html += `<div class="prop-group"><div class="prop-group-title">高架地板</div>
          <label class="prop-row" style="justify-content:space-between;cursor:pointer;">
            <span class="prop-label">置於高架地板上</span>
            <input type="checkbox" ${onRf ? 'checked' : ''} onchange="App.updateProp('${obj.id}','onRaisedFloor',this.checked)">
          </label>
          <div style="font-size:11px;color:${rf.heightMm > 0 ? '#22d3ee' : '#fbbf24'};">${onRf ? `底座墊高：${hTxt}` : '目前落於結構樓板 (SL)'}</div>
        </div>`;
      }
    }

    // 樓板荷重快篩（P6-3）：只有 rack 有 weightKg 欄位，其餘類型不顯示這個區塊
    if (typeof Nozzles !== 'undefined' && def && !['dim', 'note', 'zone', 'room', 'pillar', 'wall', 'door', 'cut', 'hot_contain', 'pipe', 'cable_tray', 'busway', 'duct'].includes(obj.type)) {
      const nozs = Nozzles.getEffectiveNozzles(obj);
      const hasEst = nozs.some(n => n.posEstimated);
      const isConf = !!(obj.catalogRef && obj.catalogRef.confidential);
      html += `<div class="prop-group">
        <div class="prop-group-title" style="display:flex;justify-content:space-between;align-items:center;">
          <span>管口 (${nozs.length})${isConf ? ' <span style="padding:1px 4px;background:#7f1d1d;color:#fecaca;border-radius:3px;font-size:10px;">機密</span>' : ''}</span>
          <button type="button" onclick="App.editObjNozzles('${obj.id}')" style="padding:2px 8px;background:#1e293b;color:#38bdf8;border:1px solid #334155;border-radius:4px;cursor:pointer;font-size:11px;">編輯管口</button>
        </div>
        ${hasEst ? '<div style="font-size:11px;color:#fbbf24;margin-bottom:4px;">⚠ 位置示意（依朝向自動排列）</div>' : ''}
        ${nozs.length ? `<div style="font-size:11px;color:#94a3b8;line-height:1.4;">${Nozzles.formatNozzleSummary(nozs)}</div>` : '<div style="font-size:11px;color:#64748b;">尚未設定管口</div>'}
      </div>`;
    }

    // 樓板荷重快篩（P6-3）：只有 rack 有 weightKg 欄位，其餘類型不顯示這個區塊
    if (obj.type === 'rack' && obj.weightKg != null) {
      const areaM2 = (obj.w / 1000) * (obj.d / 1000);
      const pointLoadKgM2 = areaM2 > 0 ? obj.weightKg / areaM2 : 0;
      const limitKnM2 = scene.floorLoadLimitKnM2 ?? 12;
      const limitKgM2 = limitKnM2 * 1000 / 9.81;
      const over = pointLoadKgM2 > limitKgM2;
      html += `<div class="prop-group">
        <div class="prop-group-title">樓板荷重快篩</div>
        <div class="prop-row"><span class="prop-label">點荷重</span>
          <span class="prop-value" style="color:${over ? '#ef8773' : '#d6d6d6'};font-weight:${over ? 700 : 400};">
            ${pointLoadKgM2.toFixed(0)} kg/m²
          </span></div>
        <div class="prop-row">
          <span class="prop-label" style="cursor:pointer;text-decoration:underline dotted;" title="點擊修改樓板荷重上限"
            onclick="App.setFloorLoadLimit()">樓板上限 (可改)</span>
          <span class="prop-value">${limitKnM2} kN/m²（≈${limitKgM2.toFixed(0)} kg/m²）</span>
        </div>
        ${over ? `<div style="font-size:11px;color:#ef8773;margin-top:4px;">點荷重超過樓板荷重上限，請與結構工程師確認樓板是否需要補強或改用其他機架位置分散重量。</div>` : ''}
      </div>`;
    }

    html += `<div class="prop-group">
      <div class="prop-group-title">共用屬性 Common</div>
      <div class="prop-row"><span class="prop-label">Tag 標記</span>
        <input class="prop-input" type="text" value="${obj.tag ?? ''}" placeholder="—"
          onchange="App.updateProp('${obj.id}','tag',this.value)" style="width:120px"></div>
      <div class="prop-row"><span class="prop-label">廠牌 Manufacturer</span>
        <input class="prop-input" type="text" value="${obj.manufacturer ?? ''}" placeholder="—"
          onchange="App.updateProp('${obj.id}','manufacturer',this.value)" style="width:120px"></div>
      <div class="prop-row"><span class="prop-label">型號 Model</span>
        <input class="prop-input" type="text" value="${obj.model ?? ''}" placeholder="—"
          onchange="App.updateProp('${obj.id}','model',this.value)" style="width:120px"></div>
      <div class="prop-row"><span class="prop-label">壓損 (kPa)</span>
        <input class="prop-input" type="number" value="${obj.pressureDrop ?? 0}" step="0.5"
          onchange="App.updateProp('${obj.id}','pressureDrop',+this.value)"></div>
      <div class="prop-row"><span class="prop-label">圖層 Layer</span>
        <select class="prop-select" onchange="App.updateProp('${obj.id}','layer',this.value)">
          ${Object.entries(LAYER_LABELS).map(([k, l]) =>
            `<option value="${k}" ${(obj.layer || 'room') === k ? 'selected' : ''}>${l}</option>`
          ).join('')}
        </select>
      </div>
      <div class="prop-row" style="align-items:flex-start;"><span class="prop-label">備註 Remark</span>
        <textarea class="prop-input" style="width:140px;height:44px;resize:vertical;font-family:inherit;"
          onchange="App.updateProp('${obj.id}','remark',this.value)">${obj.remark ?? ''}</textarea></div>
    </div>`;

    html += `<div class="prop-group">
      <div class="prop-group-title">陣列複製</div>
      <div class="prop-row">
        <span class="prop-label">方向</span>
        <select id="arr-dir" class="prop-select">
          <option value="x">X（向右）</option>
          <option value="y">Y（向下）</option>
        </select>
      </div>
      <div class="prop-row">
        <span class="prop-label">總數量</span>
        <input id="arr-count" class="prop-input" type="number" value="4" min="2" max="60" step="1">
      </div>
      <div class="prop-row">
        <span class="prop-label">間距 (mm)</span>
        <input id="arr-gap" class="prop-input" type="number" value="${obj.type === 'rack' ? 620 : Math.max(obj.w, obj.d) + 200}" step="10">
      </div>
      <button onclick="App.arraySelected()"
        style="width:100%;padding:6px;background:#172554;color:#8cc4de;border:1px solid #297aa0;border-radius:7px;font-size:12px;cursor:pointer;">
        <i class="ph ph-copy"></i> 生成陣列
      </button>
    </div>`;

    html += `<div class="prop-group">
      <div class="prop-group-title">動作</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button onclick="App.toggleLockSelected()" style="flex:1;min-width:90px;padding:6px;background:${obj.locked ? '#78350f' : '#2a2b2c'};color:${obj.locked ? '#fde68a' : '#a6a6a6'};border:1px solid ${obj.locked ? '#d97706' : '#3c3d3e'};border-radius:7px;font-size:12px;cursor:pointer;">
          <i class="ph ${obj.locked ? 'ph-lock-key-open' : 'ph-lock-key'}"></i> ${obj.locked ? '解鎖 (L)' : '鎖定 (L)'}
        </button>
        <button onclick="App.rotateSelected()" style="flex:1;min-width:70px;padding:6px;background:#2a2b2c;color:#a6a6a6;border:1px solid #3c3d3e;border-radius:7px;font-size:12px;cursor:pointer;">
          <i class="ph ph-arrow-clockwise"></i> 旋轉
        </button>
        <button onclick="App.duplicateSelected()" style="flex:1;min-width:90px;padding:6px;background:#2a2b2c;color:#a6a6a6;border:1px solid #3c3d3e;border-radius:7px;font-size:12px;cursor:pointer;">
          <i class="ph ph-copy-simple"></i> 複製 (Ctrl+D)
        </button>
        <button onclick="App.deleteSelected()" style="flex:1;min-width:70px;padding:6px;background:#450a0a;color:#ef8773;border:1px solid #7f1d1d;border-radius:7px;font-size:12px;cursor:pointer;">
          <i class="ph ph-trash"></i> 刪除
        </button>
      </div>
    </div>`;

    panel.innerHTML = html;
  }

  // ── 右側屬性面板（多選 / 群組） ────────────────────
  // 多選批次編輯用的欄位 HTML：多個物件值不同時顯示空白/(不同)，不假設哪個是「正確」值；
  // 使用者一改動就透過 App.updatePropBatch 套用到所有選取物件（一次 pushSnapshot）
  function _batchFieldHtml(p, objs) {
    const values = objs.map(o => o[p.key]);
    const allSame = values.every(v => v === values[0]);
    const shown = allSame ? (values[0] ?? p.default ?? '') : '';
    const call = (jsValue) => `App.updatePropBatch(App.getState().selectedIds,'${p.key}',${jsValue})`;

    let input;
    if (p.type === 'select') {
      input = `<select class="prop-select" onchange="${call('this.value')}">
        ${!allSame ? `<option value="" selected disabled hidden>(不同)</option>` : ''}
        ${p.options.map(op => `<option value="${op.v}" ${allSame && shown === op.v ? 'selected' : ''}>${op.l}</option>`).join('')}
      </select>`;
    } else if (p.type === 'number') {
      input = `<input class="prop-input" type="number" value="${shown}" placeholder="${allSame ? '' : '(不同)'}"
        min="${p.min ?? ''}" max="${p.max ?? ''}" step="${p.step ?? 1}" onchange="${call('+this.value')}">`;
    } else if (p.type === 'color') {
      input = `<input class="prop-input" type="color" value="${allSame ? shown : '#888888'}"
        onchange="${call('this.value')}" style="width:52px;height:26px;padding:2px;">`;
    } else if (p.type === 'textarea') {
      input = `<textarea class="prop-input" style="width:140px;height:44px;resize:vertical;font-family:inherit;"
        placeholder="${allSame ? '' : '(不同)'}" onchange="${call('this.value')}">${allSame ? shown : ''}</textarea>`;
    } else {
      input = `<input class="prop-input" type="text" value="${allSame ? shown : ''}" placeholder="${allSame ? '' : '(不同)'}"
        onchange="${call('this.value')}" style="width:120px">`;
    }
    return `<div class="prop-row"><span class="prop-label">${p.label}</span>${input}</div>`;
  }

  function _buildMultiPropPanel(ids) {
    const panel = document.getElementById('panel-content');
    const titleEl = document.getElementById('panel-title');
    const objs = ids.map(findObject).filter(Boolean);
    const isGroup = objs.length > 1 && objs[0].groupId != null && objs.every(o => o.groupId === objs[0].groupId);

    titleEl.textContent = isGroup ? `群組（${objs.length} 個物件）` : `已選取 ${objs.length} 個物件`;

    const alignBtn = (mode, label) => `
      <button onclick="App.alignSelected('${mode}')"
        style="padding:6px 4px;background:#2a2b2c;color:#a6a6a6;border:1px solid #3c3d3e;border-radius:7px;font-size:11px;cursor:pointer;">
        ${label}
      </button>`;

    let html = `<div class="prop-group">
      <div class="prop-group-title">${isGroup ? '群組資訊' : '多選'}</div>
      <div class="prop-row"><span class="prop-label">物件數量</span><span class="prop-value">${objs.length}</span></div>
    </div>`;

    // ── 批次編輯（P3-4）：同型物件顯示專屬欄位，任何情況都能批次改共用屬性 ──
    const sameType = objs.every(o => o.type === objs[0].type) ? objs[0].type : null;
    const sameTypeDef = sameType ? getObjDef(sameType) : null;
    html += `<div class="prop-group"><div class="prop-group-title">批次編輯 Batch Edit</div>`;
    if (sameTypeDef && sameTypeDef.props.length > 0) {
      sameTypeDef.props.forEach(p => { html += _batchFieldHtml(p, objs); });
    } else if (!sameTypeDef) {
      html += `<p style="font-size:11px;color:#8c8c8c;margin:0 0 4px;">選取的物件類型不同，僅能批次編輯下方共用屬性</p>`;
    }
    html += _batchFieldHtml({ key: 'tag', label: 'Tag 標記', type: 'text' }, objs);
    html += _batchFieldHtml({ key: 'manufacturer', label: '廠牌 Manufacturer', type: 'text' }, objs);
    html += _batchFieldHtml({ key: 'model', label: '型號 Model', type: 'text' }, objs);
    html += _batchFieldHtml({ key: 'layer', label: '圖層 Layer', type: 'select',
      options: Object.entries(LAYER_LABELS).map(([k, l]) => ({ v: k, l })) }, objs);
    html += `</div>`;

    html += `<div class="prop-group">
      <div class="prop-group-title">對齊 Align</div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
        ${alignBtn('left', '靠左')}${alignBtn('center-h', '水平置中')}${alignBtn('right', '靠右')}
        ${alignBtn('top', '靠上')}${alignBtn('center-v', '垂直置中')}${alignBtn('bottom', '靠下')}
      </div>
    </div>`;

    const allLocked = objs.every(o => o.locked);
    html += `<div class="prop-group">
      <div class="prop-group-title">動作</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button onclick="App.toggleLockSelected()" style="flex:1;min-width:90px;padding:6px;background:${allLocked ? '#78350f' : '#2a2b2c'};color:${allLocked ? '#fde68a' : '#a6a6a6'};border:1px solid ${allLocked ? '#d97706' : '#3c3d3e'};border-radius:7px;font-size:12px;cursor:pointer;">
          <i class="ph ${allLocked ? 'ph-lock-key-open' : 'ph-lock-key'}"></i> ${allLocked ? '全部解鎖 (L)' : '全部鎖定 (L)'}
        </button>
        <button onclick="App.mirrorSelected('h')" style="flex:1;min-width:90px;padding:6px;background:#2a2b2c;color:#a6a6a6;border:1px solid #3c3d3e;border-radius:7px;font-size:12px;cursor:pointer;">
          <i class="ph ph-flip-horizontal"></i> 水平鏡射
        </button>
        <button onclick="App.mirrorSelected('v')" style="flex:1;min-width:90px;padding:6px;background:#2a2b2c;color:#a6a6a6;border:1px solid #3c3d3e;border-radius:7px;font-size:12px;cursor:pointer;">
          <i class="ph ph-flip-vertical"></i> 垂直鏡射
        </button>
        <button onclick="App.rotateSelected()" style="flex:1;min-width:90px;padding:6px;background:#2a2b2c;color:#a6a6a6;border:1px solid #3c3d3e;border-radius:7px;font-size:12px;cursor:pointer;">
          <i class="ph ph-arrow-clockwise"></i> 旋轉
        </button>
        <button onclick="App.duplicateSelected()" style="flex:1;min-width:90px;padding:6px;background:#2a2b2c;color:#a6a6a6;border:1px solid #3c3d3e;border-radius:7px;font-size:12px;cursor:pointer;">
          <i class="ph ph-copy-simple"></i> 複製 (Ctrl+D)
        </button>
        ${isGroup
          ? `<button onclick="App.ungroupSelected()" style="flex:1;min-width:90px;padding:6px;background:#2a2b2c;color:#a6a6a6;border:1px solid #3c3d3e;border-radius:7px;font-size:12px;cursor:pointer;"><i class="ph ph-selection-slash"></i> 解散群組</button>`
          : `<button onclick="App.groupSelected()" style="flex:1;min-width:90px;padding:6px;background:#172554;color:#8cc4de;border:1px solid #297aa0;border-radius:7px;font-size:12px;cursor:pointer;"><i class="ph ph-selection-plus"></i> 建立群組</button>`}
        <button onclick="App.deleteSelected()" style="flex:1;min-width:90px;padding:6px;background:#450a0a;color:#ef8773;border:1px solid #7f1d1d;border-radius:7px;font-size:12px;cursor:pointer;">
          <i class="ph ph-trash"></i> 刪除
        </button>
      </div>
    </div>`;

    panel.innerHTML = html;
  }

  // ── 公開操作 ─────────────────────────────────────
  // 單一屬性變更的實際套用邏輯，updateProp（單選）與 updatePropBatch（多選批次）共用
  function _applyPropMutation(obj, key, value) {
    if (obj.type === 'rack' && key === 'preset' && value !== 'custom') {
      // 套用 Rack Preset：一次覆寫 kW / 尺寸 / 冷卻方式
      const preset = getRackPreset(value);
      obj.preset = value;
      if (preset) {
        obj.kw = preset.kw;
        obj.w = preset.w;
        obj.d = preset.d;
        obj.cooling = preset.cooling;
        obj.liquidPct = defaultLiquidPct(preset.cooling);
        if (preset.weightKg != null) obj.weightKg = preset.weightKg; // 樓板荷重快篩用（P6-3）
      }
    } else if (obj.type === 'rack' && key === 'cooling') {
      // 換冷卻方式時液冷比例跟著換成該方式的預設值，避免留著舊值
      obj.cooling = value;
      obj.liquidPct = defaultLiquidPct(value);
      if (obj.preset && obj.preset !== 'custom') obj.preset = 'custom';
    } else if (obj.type === 'chiller' && key === 'coolType') {
      obj.coolType = value;
      const d = CHILLER_COOLTYPE_DEFAULTS[value];
      if (d) { obj.w = d.w; obj.d = d.d; obj.h = d.h; obj.cop = d.cop; }
    } else if (key === 'elevation' && ['pipe', 'cable_tray', 'busway', 'duct'].includes(obj.type)) {
      const oldElev = typeof lineElevRange === 'function' ? lineElevRange(obj).start : (obj.elevation ?? 0);
      const delta = value - oldElev;
      obj.elevation = value;
      if (Array.isArray(obj.points)) {
        obj.points.forEach(pt => {
          if (typeof pt.z === 'number') pt.z = Math.round(pt.z + delta);
        });
      }
      if (typeof ElevEdit !== 'undefined') ElevEdit.syncHostedAccessories([obj.id], false);
    } else {
      obj[key] = value;
      // 手動微調 kW/尺寸/冷卻方式後，preset 不再代表目前數值 → 顯示為自訂
      if (obj.type === 'rack' && obj.preset && obj.preset !== 'custom' && ['kw', 'w', 'd', 'cooling'].includes(key)) {
        obj.preset = 'custom';
      }
    }
  }

  function _afterPropMutation(key) {
    _buildPropPanel();
    _redraw();
    if (activeTab === 't2') {
      Section.render();
    }
    if (activeTab === 't3') Render3D.build();
  }

  function updateProp(id, key, value) {
    const obj = findObject(id);
    if (!obj) return;
    if (LOCKED_GEOM_KEYS.has(key) && isObjectLocked(obj)) {
      _lockHint(`「${_lockName(obj)}」已鎖定，位置與尺寸不可修改`);
      _buildPropPanel(); // 把輸入框還原成原值
      return;
    }
    History.pushSnapshot(`prop-${key}`);
    _applyPropMutation(obj, key, value);
    _afterPropMutation(key);
  }

  // 多選批次編輯（P3-4）：同一次修改套用到全部選取物件，只算一次 undo 動作
  function updatePropBatch(ids, key, value) {
    if (!ids || !ids.length) return;
    const targets = ids.map(findObject).filter(Boolean)
      .filter(o => !(LOCKED_GEOM_KEYS.has(key) && isObjectLocked(o)));
    const skipped = ids.length - targets.length;
    if (!targets.length) { _lockHint('選取的物件都已鎖定，位置與尺寸不可修改'); _buildPropPanel(); return; }
    History.pushSnapshot(`batch-prop-${key}`);
    targets.forEach(obj => _applyPropMutation(obj, key, value));
    if (skipped) _lockHint(`已套用 ${targets.length} 個，略過 ${skipped} 個鎖定物件`);
    _afterPropMutation(key);
  }

  function toggleLockSelected() {
    const ids = getSelectedIds();
    if (!ids.length) {
      if (typeof Toast !== 'undefined') Toast.show('請先選取要鎖定或解鎖的物件', 'info');
      return;
    }
    const objs = ids.map(findObject).filter(Boolean);
    if (!objs.length) return;

    History.pushSnapshot('toggle-lock');
    const allLocked = objs.every(o => o.locked);
    const targetState = !allLocked;
    objs.forEach(o => { o.locked = targetState; });

    if (typeof Toast !== 'undefined') {
      Toast.show(targetState ? `已鎖定 ${objs.length} 個物件（不可移動、改尺寸、刪除）` : `已解除 ${objs.length} 個物件的鎖定`, 'success');
    }
    _buildPropPanel();
    _redraw();
  }

  function unlockAll() {
    const locked = state.objects.filter(o => o.locked);
    const layerLocked = Object.keys(layerState).filter(k => layerState[k]?.locked);
    if (!locked.length && !layerLocked.length) { Toast.show('目前沒有鎖定的物件', 'info'); return; }
    History.pushSnapshot('unlock-all');
    locked.forEach(o => { o.locked = false; });
    layerLocked.forEach(k => { layerState[k].locked = false; });
    Toast.show(`已解除 ${locked.length} 個物件${layerLocked.length ? `與 ${layerLocked.length} 個圖層` : ''}的鎖定`, 'success');
    _buildPropPanel();
    _redraw();
  }

  function selectLocked() {
    const cur = String(state.currentFloor);
    const ids = state.objects.filter(o => isObjectLocked(o) &&
      (o.floor == null || String(o.floor) === cur)).map(o => o.id);
    if (!ids.length) { Toast.show('目前樓層沒有鎖定的物件', 'info'); return; }
    selectObjects(ids);
    _buildPropPanel();
    _redraw();
  }

  function lockSameType() {
    const first = findObject(getSelectedIds()[0]);
    if (!first) { Toast.show('請先選取一個設備', 'info'); return; }
    const targets = state.objects.filter(o => o.type === first.type && !o.locked);
    if (!targets.length) { Toast.show('同類設備都已鎖定', 'info'); return; }
    History.pushSnapshot('lock-same-type');
    targets.forEach(o => { o.locked = true; });
    Toast.show(`已鎖定 ${targets.length} 個「${getObjDef(first.type)?.label || first.type}」`, 'success');
    _buildPropPanel();
    _redraw();
  }

  // 翻面 180°：每個選取物件繞自己中心轉半圈（修正正背面放反的機櫃排用，V1.3）
  function flipSelected() {
    const objs = getSelectedIds().map(findObject).filter(Boolean);
    if (!objs.length) { Toast.show('請先選取要翻面的物件', 'info'); return; }
    const ok = objs.filter(o => !isObjectLocked(o) && o.type !== 'pipe' && o.type !== 'dim');
    if (!ok.length) { _lockHint('選取的物件已鎖定，無法翻面'); return; }
    History.pushSnapshot('flip-180');
    ok.forEach(o => { o.rot = ((o.rot || 0) + 180) % 360; });
    if (ok.length < objs.length) _lockHint(`已翻面 ${ok.length} 個，略過 ${objs.length - ok.length} 個鎖定或不適用的物件`);
    _buildPropPanel();
    _redraw();
    if (activeTab === 't3') Render3D.build();
  }

  function rotateSelected() {
    const ids = getSelectedIds();
    if (!ids.length) return;

    const objs = ids.map(id => findObject(id)).filter(Boolean);
    if (!objs.length) return;

    const rotatable = objs.filter(o => !isObjectLocked(o));
    if (!rotatable.length) {
      _lockHint('選取的物件已鎖定，無法旋轉（按 L 解鎖）');
      return;
    }

    History.pushSnapshot('rotate');

    if (rotatable.length === 1) {
      // 單選：只旋轉自身角度，不需要位移
      rotatable[0].rot = ((rotatable[0].rot || 0) + 90) % 360;
    } else {
      // 多選：以所有可旋轉選取物件的共同包圍框中心為軸，整體旋轉 90°
      const cx = rotatable.reduce((s, o) => s + o.x, 0) / rotatable.length;
      const cy = rotatable.reduce((s, o) => s + o.y, 0) / rotatable.length;

      rotatable.forEach(o => {
        // 繞 (cx, cy) 旋轉 +90°：x' = cx-(y-cy),  y' = cy+(x-cx)
        const dx = o.x - cx;
        const dy = o.y - cy;
        o.x = cx - dy;
        o.y = cy + dx;
        o.rot = ((o.rot || 0) + 90) % 360;
      });
    }

    _buildPropPanel();
    _redraw();

    if (activeTab === 't3') {
      Render3D.build();
    }
  }


  function deleteSelected() {
    const ids = getSelectedIds();
    if (!ids.length) return;
    const objs = ids.map(findObject).filter(Boolean);
    if (!objs.length) return;

    const deletable = objs.filter(o => !isObjectLocked(o));
    if (!deletable.length) {
      _lockHint('選取的物件已鎖定，無法刪除（按 L 解鎖）');
      return;
    }

    const lockedCount = objs.length - deletable.length;
    History.pushSnapshot('delete');
    const deleteIds = new Set(deletable.map(o => o.id));
    state.objects = state.objects.filter(o => !deleteIds.has(o.id));
    if (typeof ElevEdit !== 'undefined') ElevEdit.syncHostedAccessories(null, true);

    if (lockedCount > 0) {
      if (typeof Toast !== 'undefined') Toast.show(`已刪除 ${deletable.length} 個物件，保留 ${lockedCount} 個已鎖定物件`, 'info');
      _redraw();
      _buildPropPanel();
    } else {
      _selectObj(null);
      _redraw();
    }

    if (activeTab === 't3') {
      Render3D.build();
    }
  }

  // ── 對齊（2 個以上選取才有意義） ────────────────────
  function alignSelected(mode) {
    const ids = getSelectedIds();
    if (ids.length < 2) return;
    const objs = ids.map(findObject).filter(Boolean).filter(o => !isObjectLocked(o));
    if (objs.length < 2) {
      _lockHint('可對齊的未鎖定物件不足 2 個');
      return;
    }
    const boxes = objs.map(obj => ({ obj, box: _effAABB(obj) }));
    History.pushSnapshot(`align-${mode}`);

    if (mode === 'left') {
      const minX = Math.min(...boxes.map(b => b.box.x1));
      boxes.forEach(b => { b.obj.x += minX - b.box.x1; });
    } else if (mode === 'right') {
      const maxX = Math.max(...boxes.map(b => b.box.x2));
      boxes.forEach(b => { b.obj.x += maxX - b.box.x2; });
    } else if (mode === 'center-h') {
      const minX = Math.min(...boxes.map(b => b.box.x1));
      const maxX = Math.max(...boxes.map(b => b.box.x2));
      const cx = (minX + maxX) / 2;
      boxes.forEach(b => { b.obj.x += cx - (b.box.x1 + b.box.x2) / 2; });
    } else if (mode === 'top') {
      const minY = Math.min(...boxes.map(b => b.box.y1));
      boxes.forEach(b => { b.obj.y += minY - b.box.y1; });
    } else if (mode === 'bottom') {
      const maxY = Math.max(...boxes.map(b => b.box.y2));
      boxes.forEach(b => { b.obj.y += maxY - b.box.y2; });
    } else if (mode === 'center-v') {
      const minY = Math.min(...boxes.map(b => b.box.y1));
      const maxY = Math.max(...boxes.map(b => b.box.y2));
      const cy = (minY + maxY) / 2;
      boxes.forEach(b => { b.obj.y += cy - (b.box.y1 + b.box.y2) / 2; });
    }

    _redraw();
    if (activeTab === 't3') Render3D.build();
  }

  // ── 鏡射（以選取範圍的外框中心為軸） ────────────────
  function mirrorSelected(axis) {
    const ids = getSelectedIds();
    if (!ids.length) return;
    const objs = ids.map(findObject).filter(Boolean).filter(o => !isObjectLocked(o));
    if (!objs.length) {
      _lockHint('選取的物件已鎖定，無法鏡射（按 L 解鎖）');
      return;
    }
    const boxes = objs.map(_effAABB);
    const cx = (Math.min(...boxes.map(b => b.x1)) + Math.max(...boxes.map(b => b.x2))) / 2;
    const cy = (Math.min(...boxes.map(b => b.y1)) + Math.max(...boxes.map(b => b.y2))) / 2;

    History.pushSnapshot(`mirror-${axis}`);
    objs.forEach(o => {
      if (axis === 'h') {
        o.x = 2 * cx - o.x;
        o.rot = ((360 - (o.rot || 0)) % 360 + 360) % 360;
      } else {
        o.y = 2 * cy - o.y;
        o.rot = ((180 - (o.rot || 0)) % 360 + 360) % 360;
      }
    });

    _redraw();
    if (activeTab === 't3') Render3D.build();
  }

  // ── 群組 / 解散群組 ────────────────────────────────
  function groupSelected() {
    const ids = getSelectedIds();
    if (ids.length < 2) return;
    History.pushSnapshot('group');
    const gid = `g-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    ids.forEach(id => { const o = findObject(id); if (o) o.groupId = gid; });
    _buildPropPanel();
    _redraw();
  }

  function ungroupSelected() {
    const ids = getSelectedIds();
    if (!ids.length) return;
    History.pushSnapshot('ungroup');
    ids.forEach(id => { const o = findObject(id); if (o) o.groupId = null; });
    _buildPropPanel();
    _redraw();
  }

  // ── 複製 / 貼上 / 快速複製（應用內剪貼簿，不使用系統剪貼簿） ──
  // 貼上偏移累積器：每次 paste 偏移一格，讓多次連續貼上不疊在同一位置
  let _pasteCount = 0;

  function copySelected() {
    const ids = getSelectedIds();
    if (!ids.length) return;
    _clipboard = ids.map(id => findObject(id)).filter(Boolean).map(o => JSON.parse(JSON.stringify(o)));
    _pasteCount = 0; // 複製後重置偏移計數
  }

  function pasteClipboard() {
    if (!_clipboard.length) return;
    History.pushSnapshot('paste');

    _pasteCount++;
    const OFFSET = TILE * 4 * _pasteCount;
    const groupIdMap = {};
    const pasted = _clipboard.map(src => {
      const clone = JSON.parse(JSON.stringify(src));
      // 使用字串型 UUID，確保與 findObject 的嚴格 === 比對相容
      clone.id = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : `o-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      clone.x += OFFSET;
      clone.y += OFFSET;
      if (scene.bounded) {
        clone.x = Math.max(clone.w / 2, Math.min(scene.lengthMm - clone.w / 2, clone.x));
        clone.y = Math.max(clone.d / 2, Math.min(scene.widthMm - clone.d / 2, clone.y));
      }
      if (clone.groupId != null) {
        if (!groupIdMap[clone.groupId]) {
          groupIdMap[clone.groupId] = `g-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        }
        clone.groupId = groupIdMap[clone.groupId]; // 貼上後另立新群組，不跟原群組混在一起
      }
      // 貼上物件歸屬到當前編輯樓層；room/pillar 維持 floor:null 當跨樓層底圖
      if (clone.type !== 'room' && clone.type !== 'pillar') clone.floor = state.currentFloor;
      return clone;
    });

    state.objects.push(...pasted);
    selectObjects(pasted.map(o => o.id));
    _buildPropPanel();
    _redraw();
    if (activeTab === 't3') Render3D.build();
  }

  function duplicateSelected() {
    const ids = getSelectedIds();
    if (!ids.length) return;
    // 快速複製：直接從當前選取複製並貼上，不影響剪貼簿狀態
    const savedClipboard = _clipboard;
    const savedPasteCount = _pasteCount;
    _clipboard = ids.map(id => findObject(id)).filter(Boolean).map(o => JSON.parse(JSON.stringify(o)));
    _pasteCount = 0;
    pasteClipboard();
    // 還原剪貼簿，讓 Ctrl+V 仍能繼續貼上原本複製的內容
    _clipboard = savedClipboard;
    _pasteCount = savedPasteCount;
  }

  // ── 套用快速配置產生器（templates.js）產生的一組物件 ──
  // 呼叫端（Templates._apply()）負責先 History.pushSnapshot()，這裡只管
  // 把物件放進畫布、標成同一個群組、選取並重繪。
  function insertGeneratedObjects(objs, opts = {}) {
    if (!objs.length) return;
    if (objs.length > 1 && opts.group !== false) {
      const gid = `g-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      objs.forEach(o => { o.groupId = gid; });
    }
    // 快速配置/AI 配置產生的物件歸屬到目前編輯的樓層；room/pillar 維持
    // floor:null 當跨樓層底圖，不要被綁到單一樓層（見 objects.js createObject）
    objs.forEach(o => { if (o.floor == null && o.type !== 'room' && o.type !== 'pillar') o.floor = state.currentFloor; });
    state.objects.push(...objs);
    selectObjects(objs.map(o => o.id));
    _buildPropPanel();
    _redraw();
    if (activeTab === 't3') Render3D.build();
  }

  async function clearAll() {
    const lockedN = state.objects.filter(isObjectLocked).length;
    const ok = await Dialog.confirm({
      title: '清除全部物件',
      message: lockedN
        ? `未鎖定的物件都會被清除，${lockedN} 個鎖定物件會保留（可用 Ctrl+Z 復原）。`
        : '畫布上的物件都會被清除（可用 Ctrl+Z 復原）。',
      okText: '清除', danger: true,
    });
    if (!ok) return;
    History.pushSnapshot('clear-all');
    state.objects = state.objects.filter(isObjectLocked);
    _selectObj(null);
    _redraw();

    if (activeTab === 't3') {
      Render3D.build();
    }
  }

  // ── 陣列複製 ──────────────────────────────────────
  function arraySelected() {
    const obj = findObject(getPrimarySelected());
    if (!obj) return;
    const dir   = document.getElementById('arr-dir')?.value || 'x';
    const count = Math.max(2, Math.min(60, +document.getElementById('arr-count')?.value || 4));
    const gap   = +document.getElementById('arr-gap')?.value || 620;

    // 標籤流水號：取現有同型物件的最大數字尾碼接續
    const m = (obj.label || '').match(/^(.*?)(\d+)$/);
    const prefix = m ? m[1] : `${obj.type.toUpperCase().substring(0, 4)}-`;
    const padLen = m ? m[2].length : 2;
    let maxN = 0;
    state.objects.forEach(o => {
      if (o.type !== obj.type) return;
      const mm = (o.label || '').match(/(\d+)$/);
      if (mm) maxN = Math.max(maxN, +mm[1]);
    });

    History.pushSnapshot('array-copy');
    for (let i = 1; i < count; i++) {
      const clone = JSON.parse(JSON.stringify(obj));
      clone.id = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : `o-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      clone.groupId = null;
      if (clone.type !== 'room' && clone.type !== 'pillar') clone.floor = state.currentFloor;
      if (dir === 'x') clone.x = obj.x + i * gap;
      else             clone.y = obj.y + i * gap;
      // 貨櫃等 bounded 場景夾回牆內
      if (scene.bounded) {
        clone.x = Math.max(clone.w/2, Math.min(scene.lengthMm - clone.w/2, clone.x));
        clone.y = Math.max(clone.d/2, Math.min(scene.widthMm  - clone.d/2, clone.y));
      }
      clone.label = `${prefix}${String(maxN + i).padStart(padLen, '0')}`;
      state.objects.push(clone);
    }
    _redraw();

    if (activeTab === 't3') {
      Render3D.build();
    }
  }

  // ── V1.8 Phase 2：高程工具對話框、視圖範圍 HUD ──
  function toggleElevViewOpt(key, val) {
    if (typeof ElevEdit === 'undefined') return;
    ElevEdit.setViewState({ [key]: !!val });
    _redraw();
  }

  function _renderViewRangeHud() {
    if (typeof ElevEdit === 'undefined') return;
    const wrap = document.getElementById('canvas-wrap');
    if (!wrap) return;
    let hud = document.getElementById('view-range-hud');
    const hasLines = state.objects.some(o => ElevEdit.isLine(o));
    if (!hasLines && !ElevEdit.getViewState().viewRangeEnabled) {
      if (hud) hud.remove();
      return;
    }
    const vs = ElevEdit.getViewState();
    if (!hud) {
      hud = document.createElement('div');
      hud.id = 'view-range-hud';
      hud.style.cssText = 'position:absolute;right:12px;bottom:148px;z-index:20;background:rgba(25,26,27,0.88);border:1px solid var(--border,#2A2B2C);border-radius:6px;padding:5px 8px;display:flex;align-items:center;gap:6px;font-size:11px;color:var(--fg,#BFBFBF);';
      hud.innerHTML = `
        <label style="display:flex;align-items:center;gap:4px;cursor:pointer;">
          <input id="vr-enable" type="checkbox"> 視圖高程範圍
        </label>
        <input id="vr-min" type="number" step="0.1" min="0" max="15" style="width:48px;background:var(--bg-input,#191A1B);border:1px solid var(--border-input,#333536);color:var(--fg-strong,#E6E6E6);padding:1px 3px;font-size:11px;">
        <span>～</span>
        <input id="vr-max" type="number" step="0.1" min="0" max="15" style="width:48px;background:var(--bg-input,#191A1B);border:1px solid var(--border-input,#333536);color:var(--fg-strong,#E6E6E6);padding:1px 3px;font-size:11px;">
        <span>m</span>`;
      wrap.appendChild(hud);
      const en = hud.querySelector('#vr-enable');
      const mn = hud.querySelector('#vr-min');
      const mx = hud.querySelector('#vr-max');
      const sync = () => {
        ElevEdit.setViewState({
          viewRangeEnabled: !!en.checked,
          viewRangeMinMm: Math.round((parseFloat(mn.value) || 0) * 1000),
          viewRangeMaxMm: Math.round((parseFloat(mx.value) || 12) * 1000),
        });
        _redraw();
      };
      en.addEventListener('change', sync);
      mn.addEventListener('change', sync);
      mx.addEventListener('change', sync);
    }
    const enEl = hud.querySelector('#vr-enable');
    const mnEl = hud.querySelector('#vr-min');
    const mxEl = hud.querySelector('#vr-max');
    if (enEl && document.activeElement !== enEl) enEl.checked = !!vs.viewRangeEnabled;
    if (mnEl && document.activeElement !== mnEl) mnEl.value = (vs.viewRangeMinMm / 1000).toFixed(1);
    if (mxEl && document.activeElement !== mxEl) mxEl.value = (vs.viewRangeMaxMm / 1000).toFixed(1);
  }

  async function shiftElevationDialog() {
    if (typeof ElevEdit === 'undefined' || typeof Dialog === 'undefined' || !Dialog.form) return false;
    const objs = getSelectedIds().map(findObject).filter(o => o && ElevEdit.isLine(o));
    if (!objs.length) return false;
    const res = await Dialog.form({
      title: `上移／下移高程（已選 ${objs.length} 條）`,
      fields: [
        { key: 'deltaMm', label: '移動距離 (mm，正數上移／負數下移)', type: 'number', value: 300 },
      ],
    });
    if (!res) return false;
    const n = ElevEdit.shiftLinesElevation(objs, Number(res.deltaMm) || 0);
    if (n > 0) {
      _buildPropPanel();
      _redraw();
      if (activeTab === 't3') Render3D.build();
      if (typeof Toast !== 'undefined') Toast.show(`已調整 ${n} 條線高程 ${res.deltaMm} mm`, 'success');
    }
    return n > 0;
  }

  async function alignElevationDialog() {
    if (typeof ElevEdit === 'undefined' || typeof Dialog === 'undefined' || !Dialog.form) return false;
    const ids = getSelectedIds().filter(id => ElevEdit.isLine(findObject(id)));
    if (!ids.length) return false;
    const res = await Dialog.form({
      title: '對齊高程到參考線',
      fields: [
        { key: 'mode', label: '對齊方式', type: 'select', value: 'above', options: [
          { value: 'match', label: '與參考線同高程' },
          { value: 'above', label: '在參考線頂面上方 + 間距' },
          { value: 'below', label: '在參考線底面下方 - 間距' },
        ]},
        { key: 'gapMm', label: '淨間距 (mm)', type: 'number', value: 300 },
      ],
    });
    if (!res) return false;
    ElevEdit.startAlignPick(ids, res.mode, Number(res.gapMm) || 0);
    canvas2d.style.cursor = 'crosshair';
    if (typeof Toast !== 'undefined') Toast.show('請點擊要對齊的目標參考線', 'info');
    return true;
  }

  function selectSameElevation(id) {
    if (typeof ElevEdit === 'undefined') return [];
    const obj = findObject(id);
    if (!obj) return [];
    const matched = ElevEdit.selectSameElevation(obj, state.objects, 10);
    if (matched.length) {
      selectObjects(matched);
      _buildPropPanel();
      _redraw();
      if (typeof Toast !== 'undefined') Toast.show(`已選取 ${matched.length} 條同高程線段`, 'info');
    }
    return matched;
  }

  async function editElevPresetsDialog() {
    if (typeof ElevEdit === 'undefined' || typeof Dialog === 'undefined' || !Dialog.form) return false;
    const list = ElevEdit.getPresets();
    const res = await Dialog.form({
      title: '設定高程預設層（僅供新建預設，不連動既有線）',
      fields: list.map((p, idx) => ({
        key: `p_${idx}`,
        label: `${p.name} (mm) — ${p.note || '使用者設定'}`,
        type: 'number',
        value: p.elevMm,
      })),
    });
    if (!res) return false;
    const next = list.map((p, idx) => ({ ...p, elevMm: Math.round(Number(res[`p_${idx}`]) || p.elevMm) }));
    ElevEdit.setPresets(next);
    if (typeof MepDraw !== 'undefined' && MepDraw.isTool(state.tool)) MepDraw.renderOptionsBar(state.tool);
    if (typeof Toast !== 'undefined') Toast.show('已更新高程預設層', 'success');
    return true;
  }

  async function crossoverOffsetDialog(idA, idB) {
    if (typeof ElevEdit === 'undefined' || typeof Dialog === 'undefined' || !Dialog.form) return false;
    const objA = findObject(idA), objB = findObject(idB);
    if (!objA || !objB) return false;
    const res = await Dialog.form({
      title: '管線交叉避讓（上翻／下翻）',
      fields: [
        { key: 'moveWhich', label: '要調整哪一條線', type: 'select', value: String(objA.id), options: [
          { value: String(objA.id), label: objA.label || objA.type },
          { value: String(objB.id), label: objB.label || objB.type },
        ]},
        { key: 'direction', label: '避讓方向', type: 'select', value: 'up', options: [
          { value: 'up', label: '上翻避讓 (⊓)' },
          { value: 'down', label: '下翻避讓 (⊔)' },
        ]},
        { key: 'clearanceMm', label: '淨距 (mm)', type: 'number', value: typeof assume === 'function' ? assume('mepOffsetClearanceMm') : 200 },
        { key: 'sideDistMm', label: '兩側展開距離 (mm)', type: 'number', value: typeof assume === 'function' ? assume('mepOffsetSlopeRunMm') : 300 },
      ],
    });
    if (!res) return false;
    const lineObj = String(res.moveWhich) === String(objB.id) ? objB : objA;
    const refObj = String(res.moveWhich) === String(objB.id) ? objA : objB;
    const ok = ElevEdit.applyCrossoverOffset(lineObj, refObj, {
      direction: res.direction,
      clearanceMm: Number(res.clearanceMm),
      sideDistMm: Number(res.sideDistMm),
    });
    if (ok) {
      _buildPropPanel();
      _redraw();
      if (activeTab === 't3') Render3D.build();
      if (typeof Toast !== 'undefined') Toast.show(`已為 ${lineObj.label || lineObj.type} 建立避讓段`, 'success');
    } else if (typeof Toast !== 'undefined') {
      Toast.show('兩條線長度不足或已鎖定，無法建立避讓', 'warn');
    }
    return ok;
  }

  // ── 專案載入（ProjectManager 呼叫，取代舊的 importJSON/exportJSON） ──
  // data: { objects, cut } —— ProjectManager 已完成 validateProject/版本遷移，
  // 這裡只負責把資料套進畫布並重繪。
  function loadProjectData(data) {
    if (typeof loadCustomEquipTypesFromList === 'function' && Array.isArray(data.customEquipTypes)) {
      loadCustomEquipTypesFromList(data.customEquipTypes);
    }
    replaceAll(data.objects, data.cut ?? null);
    state.sections = Array.isArray(data.sections) ? structuredClone(data.sections) : [];
    state.activeSectionId = data.activeSectionId ?? state.sections[0]?.id ?? null;
    if (!state.extensions) state.extensions = {};
    state.extensions.equipmentTypes = Array.isArray(data.equipmentTypes) ? structuredClone(data.equipmentTypes) : [];
    state.extensions.layoutCriteria = typeof normalizeLayoutCriteria === 'function' ? normalizeLayoutCriteria(data.layoutCriteria) : null;
    // 修正：配管準則／迴路表／AI 配管決策原本存檔有寫、開檔沒讀回
    state.extensions.pipingCriteria = data.pipingCriteria
      ? (typeof PipingLoops !== 'undefined' && PipingLoops.normalizeCriteria ? PipingLoops.normalizeCriteria(data.pipingCriteria) : structuredClone(data.pipingCriteria))
      : null;
    state.extensions.pipingLoops = Array.isArray(data.pipingLoops) ? structuredClone(data.pipingLoops) : [];
    state.extensions.pipingDecisions = Array.isArray(data.pipingDecisions) ? structuredClone(data.pipingDecisions) : [];
    if (typeof Library !== 'undefined' && Library.render) Library.render();
    _selectObj(null);
    _redraw();
    if (activeTab === 't3') Render3D.build();
  }

  return {
    init, setStep, setLayer, setTool, setEquipTypeTool,
    updateProp, updatePropBatch, toggleLockSelected, flipSelected, detachPipe, reattachPipe, unlockAll, selectLocked, lockSameType, rotateSelected, deleteSelected, clearAll,
    arraySelected, toggleClearance, toggleGrid, toggleSnap, toggleOsnap, togglePolar, toggleOrtho,
    showRuleWarnings, jumpToWarning,
    alignSelected, mirrorSelected, groupSelected, ungroupSelected,
    copySelected, pasteClipboard, duplicateSelected, insertGeneratedObjects,
    loadProjectData, fitScene, zoomToSelection, switchTab,
    switchPanelTab, toggleLayerVisible, toggleLayerLocked, getLayerState, setLayerState,
    toggleUnit, hideContextMenu, bringToFront, sendToBack, showShortcutHelp, setFloorLoadLimit, showRoomStats,
    continueMepEndpoint, deleteMepVertex, splitMepVertex, mergeSelectedMep, startFormatBrush, layoutAlongRacksDialog,
    startPickRaisedFloorTarget(rfId) {
      setTool(null);
      _rfPickTargetId = rfId;
      if (canvas2d) canvas2d.style.cursor = 'crosshair';
      if (typeof Toast !== 'undefined') Toast.show('請在畫布上點選「房間」或「貨櫃」邊框（按 Esc 取消）', 'info');
      _buildPropPanel();
    },
    alignRaisedFloorToRoom(rfId, roomId) {
      const rf = findObject(rfId), rm = findObject(roomId);
      if (!rf || !rm) return;
      const isCtn = (rm.type === 'container20' || rm.type === 'container40');
      rf.x = rm.x; rf.y = rm.y; rf.rot = rm.rot || 0;
      rf.w = isCtn ? Math.max(600, (rm.w || 6100) - 120) : rm.w;
      rf.d = isCtn ? Math.max(600, (rm.d || 2440) - 120) : rm.d;
      if (!rf.label || rf.label === '高架地板') rf.label = `${rm.name || rm.label || (isCtn ? '貨櫃' : '房間')} 高架地板`;
      History.push(state);
      _buildPropPanel();
      _redraw();
    },
    toggleShowPedestals(val) {
      if (typeof Render3D !== 'undefined' && Render3D.setShowPedestals) {
        Render3D.setShowPedestals(!!val);
      }
    },
    getElevDisplayRef() { return _elevDisplayRef; },
    getShowSubfloorPipes() { return _showSubfloorPipes; },
    setShowSubfloorPipes(v) { _showSubfloorPipes = !!v; _redraw(); },
    setElevDisplayRef(ref) {
      _elevDisplayRef = (ref === 'FL') ? 'FL' : 'SL';
      _buildPropPanel();
      _redraw();
    },
    updateElevFromDisplay(id, rawVal) {
      const obj = findObject(id);
      if (!obj || rawVal === '') return;
      const v = +rawVal;
      if (!isFinite(v)) return;
      const rfOff = (_elevDisplayRef === 'FL') ? _rfOffsetForElev(obj) : 0;
      updateProp(id, 'elevation', v + rfOff);
    },
    arrayPerfTileRow(id) {
      const src = findObject(id);
      if (!src || src.type !== 'perf_tile') return;
      const cntStr = prompt('要往右側 (+X) 或下方 (+Y) 連續鋪設幾片？（含本片）', '8');
      const count = parseInt(cntStr, 10);
      if (!(count > 1) || count > 200) return;
      const dir = (prompt('鋪設方向：輸入 X (水平) 或 Y (垂直)', 'X') || 'X').trim().toUpperCase();
      const dx = dir === 'Y' ? 0 : (src.w || 600);
      const dy = dir === 'Y' ? (src.d || 600) : 0;
      for (let i = 1; i < count; i++) {
        const cloneObj = createObject('perf_tile', src.x + dx * i, src.y + dy * i, {
          w: src.w, d: src.d, rot: src.rot || 0, openAreaPct: src.openAreaPct ?? null, floor: src.floor
        });
        if (cloneObj) state.objects.push(cloneObj);
      }
      History.push(state);
      _redraw();
      showToast(`已鋪設 ${count} 片出風地板`, 'success');
    },
    editObjNozzles(id) {
      const obj = findObject(id);
      if (!obj || typeof Nozzles === 'undefined' || typeof EquipTypes === 'undefined') return;
      const cur = Nozzles.getEffectiveNozzles(obj);
      EquipTypes.openNozzleModal({
        title: obj.label || obj.type,
        dimsMm: { w: obj.w, d: obj.d, h: obj.h },
        equipType: obj.type,
        nozzles: cur,
        onSave: list => {
          obj.nozzles = list;
          History.push(state);
          _buildPropPanel();
          _redraw();
        },
      });
    },
    autoRouteCurrentFloor() {
      if (typeof AutoRoute === 'undefined') return;
      const runNow = () => {
        const crit = state.extensions?.pipingCriteria || null;
        const res = AutoRoute.routeTcsV2(state.objects, { floor: state.currentFloor, criteria: crit, allowTopologyOnly: true });
        if (!res.ok && res.missing?.length) {
          const names = res.missing.slice(0, 8).map(m => `${m.label}: ${m.reason}`).join('\n');
          if (typeof Toast !== 'undefined') Toast.show(`自動配管已停止：尚有 ${res.missing.length} 項缺漏\n${names}`, 'warn');
          return res;
        }
        if (!res.pipes.length) {
          if (typeof Toast !== 'undefined') Toast.show('目前樓層沒有可自動配管的管口', 'info');
          return res;
        }
        state.objects = state.objects.filter(o => !(o.autoRoute && !o.userEdited && (o.floor == null || String(o.floor) === String(state.currentFloor))));
        insertGeneratedObjects(res.pipes, { clearExistingAuto: false });
        const rp = res.report;
        if (typeof Toast !== 'undefined') Toast.show(`TCS 自動配管完成：接上 ${rp.connectedRacks} 台機櫃，死路 ${rp.deadEnds}，碰撞 ${rp.collisions.pipeHac}`, 'info');
        return res;
      };
      if (typeof PipingLoops !== 'undefined' && PipingLoops.openSummaryCard) {
        PipingLoops.openSummaryCard(runNow);
        return;
      }
      return runNow();
    },
    checkPipingCurrentFloor() {
      if (typeof AutoRoute === 'undefined') return null;
      const floorObjs = state.objects.filter(o => o.floor == null || String(o.floor) === String(state.currentFloor));
      const res = AutoRoute.checkPiping(floorObjs, { criteria: state.extensions?.pipingCriteria || null });
      if (typeof Toast !== 'undefined') {
        const subErr = (res.subfloorClearanceErrors?.length || 0) + (res.subfloorBoundaryErrors?.length || 0);
        Toast.show(`檢查配管：死路 ${res.deadEnds.length}、碰撞 ${res.collisions.length}、系統不符 ${res.roleMismatches.length}${subErr ? `、地板下違規 ${subErr}` : ''}${res.penetrations?.length ? `；穿牆 ${res.penetrations.length} 處（不算碰撞，套管清單見「匯出」）` : ''}`, res.ok ? 'info' : 'warn');
      }
      return res;
    },
    exportAiRoutingInput() {
      if (typeof AutoRoute === 'undefined') return null;
      const payload = AutoRoute.exportRoutingInput(state.objects, {
        floor: state.currentFloor,
        criteria: state.extensions?.pipingCriteria || null,
        loops: state.extensions?.pipingLoops || [],
      });
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `aidc_auto_route_input_v2_F${state.currentFloor ?? 0}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (typeof Toast !== 'undefined') {
        Toast.show(`已匯出交換檔 v2：${payload.nozzles.length} 個管口、${payload.racks.length} 台機櫃、${payload.cduGroups.length} 組 CDU`, 'info');
      }
      return payload;
    },
    importAiRoutingResult(rawJsonOpt) {
      if (typeof AutoRoute === 'undefined') return null;
      const handleParsed = (parsed) => {
        const res = AutoRoute.importRoutingResult(parsed, state.objects, {
          floor: state.currentFloor,
          criteria: state.extensions?.pipingCriteria || null,
        });
        if (!res.ok) {
          const dead = res.check?.deadEnds?.length ?? 0;
          const col = res.check?.collisions?.length ?? 0;
          const msg = `匯入被拒絕：${res.error || '檢查未通過'}（死路 ${dead}、碰撞 ${col}）`;
          if (typeof Toast !== 'undefined') Toast.show(msg, 'warn');
          return res;
        }
        const old = document.getElementById('ai-route-review-modal');
        if (old) old.remove();
        const modal = document.createElement('div');
        modal.id = 'ai-route-review-modal';
        modal.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.72);z-index:9999;display:flex;align-items:center;justify-content:center;';
        const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const rows = (res.decisions || []).map(d =>
          `<tr style="border-bottom:1px solid #334155;">
            <td style="padding:5px 8px;color:#cbd5e1;">${esc(d.key)}</td>
            <td style="padding:5px 8px;color:#38bdf8;font-weight:600;">${esc(d.value)} ${esc(d.unit || '')}</td>
            <td style="padding:5px 8px;color:#94a3b8;">${esc(d.reason)}</td>
          </tr>`
        ).join('') || '<tr><td colspan="3" style="padding:8px;color:#94a3b8;">（無附帶自動判斷項目）</td></tr>';
        modal.innerHTML = `<div style="width:620px;max-width:94vw;max-height:86vh;overflow:auto;background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:10px;padding:16px;font-size:13px;">
          <h3 style="margin:0 0 8px;font-size:15px;">審核 AI 配管結果（通過自動檢查）</h3>
          <div style="margin-bottom:10px;padding:8px;background:#1e293b;border-radius:6px;color:#5eead4;">
            管段數：${res.pipes.length} 條｜死路：${res.check.deadEnds.length}｜碰撞：${res.check.collisions.length}｜系統不符：${res.check.roleMismatches.length}${res.check.penetrations?.length ? `｜穿牆：${res.check.penetrations.length} 處` : ''}
          </div>
          <div style="font-weight:600;margin-bottom:4px;">AI 判斷理由（${(res.decisions || []).length} 項）</div>
          <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px;">
            <thead><tr style="background:#1e293b;text-align:left;"><th style="padding:5px 8px;">項目</th><th style="padding:5px 8px;">採用值</th><th style="padding:5px 8px;">判斷理由</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <div style="display:flex;justify-content:flex-end;gap:8px;">
            <button id="ai-review-cancel" style="padding:6px 14px;background:#334155;color:#e2e8f0;border:none;border-radius:6px;cursor:pointer;">取消</button>
            <button id="ai-review-accept" style="padding:6px 14px;background:#0f766e;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:600;">接受並寫入</button>
          </div>
        </div>`;
        document.body.appendChild(modal);
        modal.querySelector('#ai-review-cancel').onclick = () => modal.remove();
        modal.querySelector('#ai-review-accept').onclick = () => {
          state.objects = state.objects.filter(o => !(o.autoRoute && !o.userEdited && (o.floor == null || String(o.floor) === String(state.currentFloor))));
          insertGeneratedObjects(res.pipes, { clearExistingAuto: false });
          if (!state.extensions) state.extensions = {};
          state.extensions.pipingDecisions = (res.decisions || []).map(d => ({ ...d }));
          if (typeof ProjectManager !== 'undefined' && ProjectManager.markDirty) ProjectManager.markDirty();
          modal.remove();
          if (typeof Toast !== 'undefined') Toast.show(`已寫入 AI 配管 ${res.pipes.length} 條管段並記錄 ${(res.decisions || []).length} 項判斷理由`, 'info');
        };
        return res;
      };
      if (rawJsonOpt) return handleParsed(rawJsonOpt);
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.json';
      inp.onchange = () => {
        const f = inp.files?.[0];
        if (!f) return;
        f.text().then(txt => {
          try { handleParsed(JSON.parse(txt)); }
          catch (err) { if (typeof Toast !== 'undefined') Toast.show(`JSON 解析失敗：${err.message}`, 'warn'); }
        });
      };
      inp.click();
      return null;
    },
    toggleElevViewOpt, shiftElevationDialog, alignElevationDialog, selectSameElevation, editElevPresetsDialog, crossoverOffsetDialog,
    // 樓層管理
    setCurrentFloor, addFloor, removeFloor, editFloorDialog, toggleUnderlay,
    getState: () => ({ ...state, step }),
    getScene: () => scene,
    getThumbnail,
    getActiveTab: () => activeTab,
    redraw: _redraw,
    worldToScreen, screenToWorld,
    getMetrics,
  };

})();
