// ── Three.js 3D 檢視模組 ────────────────────────────────────────────────
// 在 3D 中檢視設備佈局（多樓層、天花板層、標籤、視角書籤）。V1.2 起已移除 CFD 熱場模擬與工程指標面板。

const Render3D = (() => {

  let _state  = null;
  let _scene3 = null;
  let _sceneConfig = null;
  let _renderer, _camera, _controls;
  
  let _meshes  = [];
  let _pipes3  = [];
  let _racks3d = []; 
  let _fans3d  = [];  
  let _labels3d = [];
  let _mepReducerMap = null;

  let _showPipes = true;
  let _isExploded = false;
  let _animateActive = false;
  let _frameId = null;

  // P5-1：近景精細、遠景實例化。場景物件數（不含 dim/note/zone 等純標註）
  // 超過這個門檻時，一般箱型設備改用 THREE.InstancedMesh 繪製（簡化幾何：
  // 主箱體＋前面板色條），換取大量物件時的可用 FPS；門檻以下維持現行的
  // 逐物件精細模型（Fanwall/Chiller 等辨識度細節、開門動畫、LED 閃爍等）。
  const DETAIL_THRESHOLD = 150;
  const INSTANCE_ELIGIBLE_TYPES = [
    'rack', 'netrack', 'crac', 'cdu', 'inrow', 'fanwall', 'sidecar', 'chiller', 'drycooler',
    'cooling_tower', 'pump_station', 'plate_hex', 'buffer_tank',
    'ups', 'battery', 'pdu', 'genset', 'transformer', 'tank', 'firecab',
    'door', 'pillar', 'wall',
  ];
  let _useInstancing = false;
  let _ceilingVisible = true;
  let _floorYOffset = {}; // { floorId: cumulativeHeightM } — 樓層累積 Y 偏移表
  let _selectedFloor = 'all'; // 'all' 或 樓層 id (如 0, 1, 2)

  // 3D 量測狀態（Revit 風格：兩點量測 / 對地淨高 + 表面/上/中/下參考點）
  let _measure3DActive = false;
  let _measureMode = 'two_point'; // 'two_point' | 'to_floor'
  let _measureRefMode = 'surface'; // 'surface' | 'top' | 'center' | 'bottom'
  let _measure3DPts = [];       // 目前已點擊的第一點 [Vector3]
  let _measure3DGroup = null;   // 已完成的 3D 量測標註群組
  let _measure3DPreview = null; // 滑鼠移動中的預覽線與即時標籤
  let _measureSnapMarker = null; // 滑鼠懸停時的 3D 面鎖點預覽標記
  let _measureDownPos = null;   // 區分 OrbitControls 拖曳與點擊量測
  let _measureHL = { hover: null, pick1: null }; // 被量測設備變色高亮紀錄

  // FPS 計數（P5-1 驗收：1,000 rack 場景 ≥ 30 FPS）
  let _fpsFrames = 0, _fpsLastT = 0, _fpsValue = 0;


  const OBJ_HEIGHT = {
    rack:       2000,
    netrack:    2000,
    crac:       2000,
    cdu:        2000,
    fanwall:    2800,
    inrow:      2000,
    sidecar:    2000,
    chiller:    2200,
    drycooler:  2600,
    cooling_tower: 3600,
    pump_station:  1400,
    plate_hex:     1800,
    buffer_tank:   3400,
    ups:        1800,
    pdu:        1800,
    battery:    2000,
    genset:     2500,
    transformer: 2000,
    hot_contain: 2400,
    busduct:    200,
    pillar:    3000,
    wall:      3000,
    door:      2100,
    tank:      2500,
    firecab:   2000,
    container20: 2400,
    container40: 2400,
  };

  let _labelMode = 'all'; // 'all' | 'key' | 'none'
  let _hoverBoxHelper = null;
  let _hoverThrottled = false;

  const TYPE_BADGE = {
    rack:          { badge: '機櫃', cat: 'IT 伺服器', color: '#38bdf8', isKey: false },
    netrack:       { badge: '網通', cat: '網路交換機', color: '#4ade80', isKey: false },
    cdu:           { badge: 'CDU',  cat: '液冷分配單元', color: '#c084fc', isKey: true },
    sidecar:       { badge: '側置', cat: '側置液冷機組', color: '#c084fc', isKey: true },
    crac:          { badge: '空調', cat: '精密空調機', color: '#22d3ee', isKey: true },
    fanwall:       { badge: '風牆', cat: '風牆冷卻單元', color: '#06b6d4', isKey: true },
    inrow:         { badge: '列間', cat: '列間精密空調', color: '#38bdf8', isKey: true },
    chiller:       { badge: '冰機', cat: '一次側冰水主機', color: '#60a5fa', isKey: true },
    drycooler:     { badge: '乾冷', cat: '室外乾冷器', color: '#2dd4bf', isKey: true },
    cooling_tower: { badge: '水塔', cat: '室外冷卻水塔', color: '#38bdf8', isKey: true },
    pump_station:  { badge: '水泵', cat: '循環水泵組', color: '#93c5fd', isKey: true },
    plate_hex:     { badge: '板換', cat: '板式熱交換器', color: '#34d399', isKey: true },
    buffer_tank:   { badge: '蓄冷', cat: '冰水蓄冷槽', color: '#7dd3fc', isKey: true },
    ups:           { badge: 'UPS',  cat: '不斷電電源', color: '#fbbf24', isKey: true },
    pdu:           { badge: 'PDU',  cat: '動力配電櫃', color: '#fb923c', isKey: true },
    battery:       { badge: '電池', cat: '備援電池櫃', color: '#4ade80', isKey: true },
    genset:        { badge: '發電', cat: '柴油發電機組', color: '#f97316', isKey: true },
    transformer:   { badge: '變壓', cat: '主變壓器', color: '#a3e635', isKey: true },
    container20:   { badge: '20ft貨櫃', cat: '模組化貨櫃', color: '#22c55e', isKey: true },
    container40:   { badge: '40ft貨櫃', cat: '模組化貨櫃', color: '#f97316', isKey: true },
  };

  // 模型正面做在本地 +z 的類型（建模時的慣例），_addObject3D 會多轉 180° 對齊 2D
  const FRONT_PLUS_Z = new Set(['rack', 'netrack', 'cdu', 'crac', 'ups', 'battery', 'pdu', 'fanwall']);

  // V1.3：機身用接近實物的中性色（機櫃黑、空調機淺灰、電氣櫃深灰），
  // 分類辨識交給邊線色＝2D 圖塊分類色（Symbols.PAL），兩邊視覺一致。
  const OBJ_COLOR_3D = {
    rack: 0x23262a, netrack: 0x23262a, crac: 0x8e959a, cdu: 0x3e4047, fanwall: 0x7d858a,
    inrow: 0x2b2e32, sidecar: 0x2b2e32, chiller: 0x9aa0a4, drycooler: 0x9aa0a4,
    cooling_tower: 0x7f878c, pump_station: 0x2f5f7a, plate_hex: 0x6c7378, buffer_tank: 0x8e959a,
    ups: 0x2f3236, pdu: 0x2f3236, battery: 0x2f3236, genset: 0x8a6a2e, transformer: 0x34373a,
    hot_contain: 0x5a2a24, busduct: 0x55585b, pillar: 0x5a5b5c, wall: 0x4a4b4c, door: 0x5a5b5c,
    tank: 0x8e959a, firecab: 0x4a4c4f, container20: 0x5c6b4a, container40: 0x7a5a3a,
  };

  const _hex = s => parseInt(String(s).replace('#', ''), 16);
  const OBJ_EDGE_3D = new Proxy({}, {
    get: (_, type) => (typeof Symbols !== 'undefined' && Symbols.has(type)) ? _hex(Symbols.colorOf(type)) : 0x8c8c8c,
  });


  // ── 初始化 ────────────────────────────────────────
  function init(state, sceneConfig) {
    _state = state;
    _sceneConfig = sceneConfig;
    _selectedFloor = 'all';
    if (typeof SectionBox3D !== 'undefined') SectionBox3D.resetForNewProject();
  }

  let _pendingBuildOpts = null;

  // ── 建立 3D 場景 ──────────────────────────────────
  function build(opts) {
    _pendingBuildOpts = opts || null;
    _isExploded = false;
    _ceilingVisible = true;
    const ceilBtn = document.getElementById('btn_ceiling_layer');
    if (ceilBtn) ceilBtn.classList.add('active');

    requestAnimationFrame(_build);
  }


  let _visualMode = 'realistic'; // 'realistic' | 'wireframe' | 'thermal'

  function _clearSceneRecursively(obj) {
    if (!obj) return;
    while (obj.children && obj.children.length > 0) {
      const child = obj.children[0];
      if (child.name === '__section_box_3d') {
        obj.remove(child);
        continue;
      }
      _clearSceneRecursively(child);
      obj.remove(child);
    }
    if (obj.geometry) {
      obj.geometry.dispose();
    }
    if (obj.material) {
      if (Array.isArray(obj.material)) {
        obj.material.forEach(m => m && m.dispose && m.dispose());
      } else if (obj.material.dispose) {
        obj.material.dispose();
      }
    }
  }

    // ── 計算適合近景觀察的 3D 相機位置與目標點 ──────────
  function _calcCameraFit() {
    const lenM = _sceneConfig.lengthMm / 1000;
    const widM = _sceneConfig.widthMm  / 1000;
    const diagM = Math.sqrt(lenM * lenM + widM * widM);

    let xMin = Infinity, xMax = -Infinity;
    let zMin = Infinity, zMax = -Infinity;
    let hasObjects = false;
    (_state.objects || []).forEach(o => {
      if (o.type === 'room' || o.type === 'zone' || o.type === 'dim' || o.type === 'note') return;
      const x = o.x / 1000;
      const z = o.y / 1000;
      const w = (o.w || 600) / 1000;
      const d = (o.d || 1200) / 1000;
      xMin = Math.min(xMin, x - w / 2);
      xMax = Math.max(xMax, x + w / 2);
      zMin = Math.min(zMin, z - d / 2);
      zMax = Math.max(zMax, z + d / 2);
      hasObjects = true;
    });

    let cx, cz, fitSpan;
    if (hasObjects) {
      cx = (xMin + xMax) / 2;
      cz = (zMin + zMax) / 2;
      const spanX = xMax - xMin;
      const spanZ = zMax - zMin;
      const contentSpan = Math.sqrt(spanX * spanX + spanZ * spanZ);
      // 依設備群大小計算跨度，不再強制拉大到 15~35 公尺
      fitSpan = Math.max(5, Math.min(22, contentSpan));
    } else {
      const rooms = (_state.objects || []).filter(o => o.type === 'room');
      if (rooms.length > 0) {
        const r0 = rooms[0];
        cx = r0.x / 1000;
        cz = r0.y / 1000;
        const rSpan = Math.sqrt((r0.w / 1000) ** 2 + (r0.d / 1000) ** 2);
        fitSpan = Math.max(6, Math.min(20, rSpan * 0.6));
      } else {
        cx = lenM / 2;
        cz = widM / 2;
        fitSpan = Math.min(18, diagM * 0.35);
      }
    }

    // 親近沉浸視角：相機高度約 4~8.5m，觀察距離約 6~14m，能細緻看清機房內部設備立體構造
    const camY = Math.min(8.5, Math.max(4.0, fitSpan * 0.42));
    const camOffset = Math.min(14.0, Math.max(6.0, fitSpan * 0.58));

    return {
      cx, cz, fitSpan, diagM,
      overviewPos: [cx + camOffset * 0.7, camY, cz + camOffset],
      overviewTarget: [cx, 1.0, cz],
      frontPos: [cx, 1.6, cz - fitSpan * 0.6],
      frontTarget: [cx, 1.2, cz],
      topPos: [cx, Math.min(26, Math.max(8, fitSpan * 1.1)), cz + 0.01],
      topTarget: [cx, 0.5, cz]
    };
  }

  function _build() {
    const container = document.getElementById('three_target');
    if (!container) return;
    if (typeof syncPipeRefs === 'function') syncPipeRefs();

    if (_frameId) {
      cancelAnimationFrame(_frameId);
      _frameId = null;
    }
    _animateActive = false;

    // 清理舊場景中所有幾何與自訂材質，防止 WebGL 記憶體洩漏
    if (_scene3) {
      _clearSceneRecursively(_scene3);
    } else {
      _scene3 = new THREE.Scene();
    }
    _scene3.fog = new THREE.FogExp2(0x1e1f20, 0.006);

    _meshes  = [];
    _pipes3  = [];
    _racks3d = [];
    _fans3d  = [];
    _labels3d = [];
    _fpsFrames = 0; _fpsLastT = 0; _fpsValue = 0;

    // 偵測管線與橋架異徑大小頭 (Reducer)
    _mepReducerMap = new Map();
    if (typeof findMepReducers === 'function' && typeof App !== 'undefined' && App.getState) {
      findMepReducers(App.getState().objects).forEach(r => {
        const e = _mepReducerMap.get(r.largeId) || {};
        e[r.largeEnd] = r;
        _mepReducerMap.set(r.largeId, e);
      });
    }

    // 建立單一高效率懸停高亮邊框 (Box3Helper)
    if (_hoverBoxHelper) {
      _scene3.remove(_hoverBoxHelper);
      if (_hoverBoxHelper.geometry) _hoverBoxHelper.geometry.dispose();
      _hoverBoxHelper = null;
    }
    _hoverBoxHelper = new THREE.Box3Helper(new THREE.Box3(), 0x38bdf8);
    _hoverBoxHelper.visible = false;
    if (_hoverBoxHelper.material) {
      _hoverBoxHelper.material.depthTest = false;
      _hoverBoxHelper.material.transparent = true;
      _hoverBoxHelper.material.opacity = 0.95;
    }
    _scene3.add(_hoverBoxHelper);

    const rect = container.getBoundingClientRect();
    const W = Math.floor(rect.width)  || window.innerWidth;
    const H = Math.floor(rect.height) || (window.innerHeight - 96);


    // 1. Renderer（建立一次重複利用，避免重複建立導致 WebGL 上下文遺失崩潰）
    if (!_renderer) {
      _renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
      _renderer.setSize(W, H);
      _renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      _renderer.shadowMap.enabled = true;
      _renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      _renderer.setClearColor(0x1e1f20);
      _renderer.toneMapping = THREE.ACESFilmicToneMapping;
      _renderer.toneMappingExposure = 1.0;
      _renderer.localClippingEnabled = false;
      _renderer.clippingPlanes = [];
      if ('outputEncoding' in _renderer) _renderer.outputEncoding = THREE.sRGBEncoding;
      if ('outputColorSpace' in _renderer && THREE.SRGBColorSpace) _renderer.outputColorSpace = THREE.SRGBColorSpace;
      container.appendChild(_renderer.domElement);
    } else {
      _renderer.setSize(W, H);
      if (_renderer.domElement.parentElement !== container) {
        container.innerHTML = '';
        container.appendChild(_renderer.domElement);
      }
    }

    _buildEnvMap();

    // 3. Camera & Controls
    const fit = _calcCameraFit();

    const camNear = Math.max(0.35, fit.diagM * 0.002);
    const camFar  = Math.max(1500, fit.diagM * 5);
    if (!_camera) {
      _camera = new THREE.PerspectiveCamera(50, W / H, camNear, camFar);
      _camera.position.set(fit.overviewPos[0], fit.overviewPos[1], fit.overviewPos[2]);
      _camera.lookAt(fit.overviewTarget[0], fit.overviewTarget[1], fit.overviewTarget[2]);
    } else {
      _camera.aspect = W / H;
      _camera.near = camNear;
      _camera.far = camFar;
      _camera.updateProjectionMatrix();
    }

    if (!_controls) {
      _controls = new THREE.OrbitControls(_camera, _renderer.domElement);
      _controls.target.set(fit.overviewTarget[0], fit.overviewTarget[1], fit.overviewTarget[2]);
      _controls.enableDamping = true;
      _controls.dampingFactor = 0.08;
      _controls.maxPolarAngle = Math.PI / 2 - 0.02; 
      _controls.minDistance   = 1;
      _controls.maxDistance   = fit.diagM * 3;
    } else {
      _controls.maxDistance   = fit.diagM * 3;
    }

    // 光源、地板
    _addLights();
    _addSitePad();
    _addFloor();

    // 計算多樓層累積 Y 偏移（單位：公尺）
    // floors 陣列由 state 取得；若無（舊版資料）退回單層
    const floors = (_state.floors && _state.floors.length > 0)
      ? _state.floors
      : [{ id: 0, name: '1F', roomHeightMm: 3000, plenumHeightMm: 2400 }];
    // 以 floor.id 為 key，對應「該樓層地板距離 0 層地板的高度（m）」
    _floorYOffset = {};
    let accumulated = 0;
    // 先把所有樓層依 id 排序（id 越小通常越低）
    const sortedFloors = [...floors].sort((a, b) => a.id - b.id);
    sortedFloors.forEach(f => {
      _floorYOffset[f.id] = accumulated;
      // 樓層總高 = 主機房淨高 + 天花板夾層高度（跟剖面圖用同一組數字，兩邊才會一致）
      accumulated += ((f.roomHeightMm ?? 3000) + (f.plenumHeightMm ?? 2400)) / 1000;
    });

    // 動態填入樓層顯示篩選下拉選單
    const selectEl = document.getElementById('floor3d-select');
    if (selectEl) {
      let html = `<option value="all" ${_selectedFloor === 'all' ? 'selected' : ''}>顯示所有樓層</option>`;
      sortedFloors.forEach(f => {
        html += `<option value="${f.id}" ${String(_selectedFloor) === String(f.id) ? 'selected' : ''}>僅顯示 ${f.name}</option>`;
      });
      selectEl.innerHTML = html;
    }

    // 繪製多樓層分隔板
    _buildFloorPlates3D(sortedFloors);

    // 若從平面圖帶入選取的物件，切到 3D 後立即聚焦到該物件或管線位置
    if (_pendingBuildOpts && Array.isArray(_pendingBuildOpts.focusIds) && _pendingBuildOpts.focusIds.length > 0) {
      focusObjects(_pendingBuildOpts.focusIds, true);
    }
    _pendingBuildOpts = null;

    // 依層級在 3D 中渲染分層線框
    _addRoomLayers();

    // R2：房間牆體（分段 Box，遇門留缺口）+ 地板色調，數量通常只有個位數到
    // 十幾個，不需要走 InstancedMesh 路徑，跟一般設備分開單獨處理一次
    _buildRoomWalls3D();

    // 若已匯入 IFC (BIM) 參考模型，於 3D 場景疊加精準 BIM 模型或參考管路
    const useWebIfc = typeof IfcImport !== 'undefined' && IfcImport.hasWebIfc3D && IfcImport.hasWebIfc3D();
    if (typeof IfcImport !== 'undefined') {
      IfcImport.build3d(THREE, _scene3);
    }

    // 佈置設備物件（P5-1：物件數超過門檻時，一般箱型設備改走 InstancedMesh）
    const solidObjects = _state.objects.filter(o => o.type !== 'dim' && o.type !== 'note' && o.type !== 'zone' && o.type !== 'room' &&
      (_selectedFloor === 'all' || String(o.floor ?? 0) === String(_selectedFloor))
    );
    if (useWebIfc) {
      // 已使用 web-ifc 精準 BIM 模型渲染 3D 幾何時，僅保留主要設備的 3D 浮動識別標籤
      const nonLabelTypes = new Set(['pillar', 'wall', 'door', 'dim', 'note', 'zone', 'hot_contain', 'busduct', 'pipe']);
      solidObjects.forEach(obj => {
        if (nonLabelTypes.has(obj.type) || !obj.label) return;
        const xM = obj.x / 1000, zM = obj.y / 1000;
        const hM = (obj.h || getObjDef(obj.type)?.defaultH || 2000) / 1000;
        const yM = (obj.elevation || 0) / 1000 + hM;
        _addLabel3D(obj, xM, yM + 0.22, zM, obj.layer || 'room');
      });
    } else {
      _useInstancing = solidObjects.length > DETAIL_THRESHOLD;
      if (_useInstancing) {
        const hasRaw = typeof IfcImport !== 'undefined' && IfcImport.hasMesh3D;
        const instanced = solidObjects.filter(o => INSTANCE_ELIGIBLE_TYPES.includes(o.type) && !(hasRaw && IfcImport.hasMesh3D(o.id)));
        const detailed = solidObjects.filter(o => !INSTANCE_ELIGIBLE_TYPES.includes(o.type) || (hasRaw && IfcImport.hasMesh3D(o.id)));
        _buildInstancedObjects(instanced);
        detailed.forEach(obj => _addObject3D(obj));
      } else {
        solidObjects.forEach(obj => _addObject3D(obj));
      }
    }

    // (no 3D routes generated)


    // 監聽 3D 滑鼠點擊與懸停 (移除舊監聽防重複)
    _renderer.domElement.removeEventListener('pointerdown', _on3DPointerDown);
    _renderer.domElement.removeEventListener('pointerup', _on3DPointerUp);
    _renderer.domElement.removeEventListener('click', _on3DClick);
    _renderer.domElement.removeEventListener('pointermove', _on3DPointerMove);
    _renderer.domElement.removeEventListener('pointerleave', _on3DPointerLeave);
    window.removeEventListener('keydown', _on3DKeyDown);

    _renderer.domElement.addEventListener('pointerdown', _on3DPointerDown);
    _renderer.domElement.addEventListener('pointerup', _on3DPointerUp);
    _renderer.domElement.addEventListener('click', _on3DClick);
    _renderer.domElement.addEventListener('pointermove', _on3DPointerMove);
    _renderer.domElement.addEventListener('pointerleave', _on3DPointerLeave);
    window.addEventListener('keydown', _on3DKeyDown);

    // 若有選取中的 3D 高程物件，重建後重新掛上 Z 軸把手
    if (_elevSel) _refreshElevGizmo();

    // 監聽 Resize
    window.removeEventListener('resize', _onResize);
    window.addEventListener('resize', _onResize);

    // V1.6：3D 剖面框綁定與重建後重新套用切割
    if (typeof SectionBox3D !== 'undefined') {
      SectionBox3D.attach(_scene3, _camera, _renderer, _controls, _renderer.domElement);
      SectionBox3D.setOnChange(_applyLabelMode);
      if (!SectionBox3D.isEnabled()) SectionBox3D.fitAll(solidObjects);
      if (SectionBox3D.isEnabled()) SectionBox3D.applyTo(_scene3);
      _applyLabelMode();
    }

    // 啟動動畫
    _animateActive = true;
    _animate();
  }

  // R4-1：程序化漸層天空（上冷藍下暖灰）轉 PMREM env map，讓場景內所有
  // MeshStandardMaterial 立刻有環境反射，不用逐一設定每個材質的 envMap。
  // 128px 上限（R4-4 效能守門，貼圖/env map 都不能隨場景大小長）。
  function _buildEnvMap() {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 64; // equirect 2:1
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, c.height);
    grad.addColorStop(0,    '#8a8f94'); // 上：中性灰（V1.2 去藍色調）
    grad.addColorStop(0.55, '#3c3e40'); // 中：地平線過渡
    grad.addColorStop(1,    '#3a3936'); // 下：暖灰地面反光
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, c.width, c.height);

    const skyTex = new THREE.CanvasTexture(c);
    skyTex.mapping = THREE.EquirectangularReflectionMapping;
    if ('outputEncoding' in _renderer) skyTex.encoding = THREE.sRGBEncoding;

    const pmrem = new THREE.PMREMGenerator(_renderer);
    pmrem.compileEquirectangularShader();
    _scene3.environment = pmrem.fromEquirectangular(skyTex).texture;
    skyTex.dispose();
    pmrem.dispose();
  }

  // ── 光源 ──────────────────────────────────────────
  function _addLights() {
    const ambient = new THREE.AmbientLight(0xe8e8e8, 0.85); // 適度環境光，不洗白設備和地板
    _scene3.add(ambient);

    // R4-1：物件數不多時（一般規模場景）陰影解析度拉高到 4096，細節更清楚；
    // 物件數多時維持 2048，避免陰影貼圖成為大場景的效能瓶頸
    const shadowRes = (_state?.objects?.length ?? 0) <= 300 ? 4096 : 2048;
    const sun = new THREE.DirectionalLight(0xfff5e0, 1.4); // 主光強度回到接近原本
    sun.position.set(15, 30, 15);
    sun.castShadow = true;
    sun.shadow.mapSize.width  = shadowRes;
    sun.shadow.mapSize.height = shadowRes;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    _scene3.add(sun);

    const fill = new THREE.DirectionalLight(0xd4d8dc, 0.5); // 補光適度，保留設備色調
    fill.position.set(-15, 10, -15);
    _scene3.add(fill);

    // 背面補光，消除死黑死角
    const back = new THREE.DirectionalLight(0xdcdfe2, 0.4);
    back.position.set(0, 5, -20);
    _scene3.add(back);

    // R4-1：機房頂燈示意（模擬天花板燈帶效果）
    const lenM = _sceneConfig.lengthMm / 1000;
    const widM = _sceneConfig.widthMm  / 1000;
    const H_room = (parseInt(document.getElementById('h_room')?.value) || 3000) / 1000;
    [0.2, 0.5, 0.8].forEach(f => {
      const ceilingLight = new THREE.PointLight(0xf0f0f0, 0.8, Math.max(lenM, widM) * 1.2, 1.5);
      ceilingLight.position.set(lenM * f, H_room * 0.95, widM * f);
      _scene3.add(ceilingLight);
    });
  }

  // 高架地板格線貼圖（600mm 面板接縫＋通風孔排列示意，canvas 產生）
  function _raisedFloorTexture() {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#26282a';      // 中性深灰底色（材質上還會再乘暗色）
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#3a3c3e';    // 格縫線
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 126, 126);
    ctx.fillStyle = '#1a1b1c';      // 通風孔偏深
    for (let y = 20; y < 128; y += 24) {
      for (let x = 20; x < 128; x += 24) {
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;


  }

  // R4-3：場地外圍淡色瀝青面（8m 寬），建立「建築在基地裡」的尺度感——
  // 100×100m 的場景如果只看得到白區地板本身，容易看不出這其實是一棟建築
  // 放在更大的基地上，而不是漂浮在虛空中。
  function _addSitePad() {
    if (_selectedFloor !== 'all' && String(_selectedFloor) !== '0') return;

    const lenM = _sceneConfig.lengthMm / 1000;
    const widM = _sceneConfig.widthMm  / 1000;
    const pad = 8;
    const geo = new THREE.PlaneGeometry(lenM + pad * 2, widM + pad * 2);
    const mat = new THREE.MeshStandardMaterial({ map: _concreteFloorTex(), color: 0x303234, roughness: 0.95, metalness: 0.05 });
    const padMesh = new THREE.Mesh(geo, mat);
    padMesh.rotation.x = -Math.PI / 2;
    padMesh.position.set(lenM / 2, -0.08, widM / 2);
    padMesh.receiveShadow = true;
    padMesh.userData.isSitePad = true;
    _scene3.add(padMesh);

    // 建築邊界細邊線
    const edgeGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.002, 0), new THREE.Vector3(lenM, 0.002, 0),
      new THREE.Vector3(lenM, 0.002, widM), new THREE.Vector3(0, 0.002, widM),
      new THREE.Vector3(0, 0.002, 0),
    ]);
    _scene3.add(new THREE.Line(edgeGeo, new THREE.LineBasicMaterial({ color: 0x4a4b4c })));
  }

  // 場地瀝青面貼圖（跟 models3d.js 的 _concreteFloor 同手法，各自快取各自的用途）
  let _sitePadTexCache = null;
  function _concreteFloorTex() {
    if (_sitePadTexCache) return _sitePadTexCache;
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#3a3b3c';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 900; i++) {
      const x = Math.random() * 128, y = Math.random() * 128;
      const v = Math.random() * 0.08;
      ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${v})`;
      ctx.fillRect(x, y, 1.5, 1.5);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(10, 10);
    _sitePadTexCache = tex;
    return tex;
  }

  // ── 地板（P5-4：白區用高架地板格線貼圖，貨櫃/走道場景維持素色） ──────
  function _addFloor() {
    if (_selectedFloor !== 'all' && String(_selectedFloor) !== '0') return;

    const lenM = _sceneConfig.lengthMm / 1000;
    const widM = _sceneConfig.widthMm  / 1000;
    const isWhitespace = _sceneConfig.type === 'datacenter'; // R1：whitespace 場景改名 datacenter

    const geo = new THREE.PlaneGeometry(lenM, widM);
    let mat;
    if (isWhitespace) {
      const tex = _raisedFloorTexture();
      const tileM = 0.6;
      tex.repeat.set(lenM / tileM, widM / tileM);
      // color 乘以深藍灰，影止亮色環境光把貧圖洗白
      mat = new THREE.MeshStandardMaterial({ map: tex, color: 0x2e3032, roughness: 0.92, metalness: 0.05 });
    } else {
      mat = new THREE.MeshStandardMaterial({ color: 0x161718, roughness: 0.8, metalness: 0.15 });
    }
    const floor = new THREE.Mesh(geo, mat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(lenM / 2, 0, widM / 2);
    floor.receiveShadow = true;
    floor.userData.isFloor = true;
    _scene3.add(floor);

    // 格線
    const tileM = 0.6;
    const gridHelper = new THREE.GridHelper(
      Math.max(lenM, widM) * 1.5, Math.ceil(Math.max(lenM, widM) * 1.5 / tileM),
      0x3a3b3c, 0x2a2b2c  // 中性灰格線
    );
    gridHelper.position.set(lenM / 2, 0.008, widM / 2);
    gridHelper.userData.noClip = true;
    _scene3.add(gridHelper);
  }

  // ── R2：房間牆體 + 地板色調 ─────────────────────────
  // 每段牆用分段 Box 組成（遇到吸附在這段牆上的門就從中間切開留缺口），不用
  // CSG 布林運算。牆材質半透明 35%，讓房內設備仍看得見；地板疊一層 roomType
  // 淡色平面。房間數量通常是個位數到十幾個，不需要 InstancedMesh。
  function _buildRoomWalls3D() {
    const rooms = _state.objects.filter(o => o.type === 'room' &&
      (_selectedFloor === 'all' || String(o.floor ?? 0) === String(_selectedFloor))
    );
    if (!rooms.length) return;
    const doors = _state.objects.filter(o => o.type === 'door' &&
      (_selectedFloor === 'all' || String(o.floor ?? 0) === String(_selectedFloor))
    );

    rooms.forEach(room => {
      const wallHM = (room.wallHeight ?? 3000) / 1000;
      const color = new THREE.Color(ROOM_TYPE_COLORS[room.roomType] || '#3b82f6').getHex();
      const wallMat = new THREE.MeshStandardMaterial({
        color, transparent: true, opacity: 0.35, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide,
      });

      const floorOffsetM = (_floorYOffset && room.floor != null) ? (_floorYOffset[String(room.floor)] ?? 0) : 0;

      roomWallSegments(room).forEach(seg => {
        const horizontal = (seg.side === 'top' || seg.side === 'bottom');
        const centerline = horizontal ? (seg.y1 + seg.y2) / 2 : (seg.x1 + seg.x2) / 2;
        const spanMin = horizontal ? seg.x1 : seg.y1;
        const spanMax = horizontal ? seg.x2 : seg.y2;

        // 落在這段牆上、已吸附對齊的門洞區間（沿牆方向），用來切出缺口
        const gaps = doors
          .filter(d => {
            const wantRot = horizontal ? 0 : 90;
            if (((d.rot % 180) + 180) % 180 !== wantRot) return false;
            const perp = horizontal ? d.y : d.x;
            if (Math.abs(perp - centerline) > 100) return false;
            const along = horizontal ? d.x : d.y;
            return along >= spanMin - 1 && along <= spanMax + 1;
          })
          .map(d => {
            const along = horizontal ? d.x : d.y;
            const half = d.w / 2;
            return [Math.max(spanMin, along - half), Math.min(spanMax, along + half)];
          })
          .sort((a, b) => a[0] - b[0]);

        // 用門洞區間把整段牆切成好幾段實心分段
        let cursor = spanMin;
        const solidSpans = [];
        gaps.forEach(([gs, ge]) => {
          if (gs > cursor) solidSpans.push([cursor, gs]);
          cursor = Math.max(cursor, ge);
        });
        if (cursor < spanMax) solidSpans.push([cursor, spanMax]);

        const wallT = Math.max(1, room.wallThick ?? 150);
        solidSpans.forEach(([s0, s1]) => {
          const lenMm = s1 - s0;
          if (lenMm < 10) return;
          const lenM = lenMm / 1000;
          const geo = new THREE.BoxGeometry(
            horizontal ? lenM : wallT / 1000,
            wallHM,
            horizontal ? wallT / 1000 : lenM
          );
          const mesh = new THREE.Mesh(geo, wallMat);
          const midAlong = (s0 + s1) / 2;
          mesh.position.set(
            (horizontal ? midAlong : centerline) / 1000,
            floorOffsetM + wallHM / 2,
            (horizontal ? centerline : midAlong) / 1000
          );
          mesh.userData = { layer: 'room', roomId: room.id };
          mesh.receiveShadow = true;
          _scene3.add(mesh);
          _meshes.push(mesh);
        });
      });

      // R4-3：牆頂 200mm 樑帶——沿著牆本身的 4 段跑（跟牆一樣厚，不是整個
      // 房間面積的實心平板），門洞上方本來就該有過樑，不需要跟牆體一樣切缺口
      const beamH = 0.2;
      const beamMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.2 });
      roomWallSegments(room).forEach(seg => {
        const horizontal = (seg.side === 'top' || seg.side === 'bottom');
        const lenM = (horizontal ? (seg.x2 - seg.x1) : (seg.y2 - seg.y1)) / 1000;
        const wallT = Math.max(1, room.wallThick ?? 150) / 1000;
        const beamGeo = new THREE.BoxGeometry(horizontal ? lenM : wallT, beamH, horizontal ? wallT : lenM);
        const beam = new THREE.Mesh(beamGeo, beamMat);
        beam.position.set(
          (seg.x1 + seg.x2) / 2 / 1000, floorOffsetM + wallHM + beamH / 2, (seg.y1 + seg.y2) / 2 / 1000
        );
        _scene3.add(beam);
        _meshes.push(beam);
        _scene3.add(new THREE.LineSegments(new THREE.EdgesGeometry(beamGeo),
          new THREE.LineBasicMaterial({ color: 0x334155 })).translateX(beam.position.x).translateY(beam.position.y).translateZ(beam.position.z));
      });

      // 房間地板淡色（疊在主地板上方一點點，避免 z-fighting）
      const box = effAABB(room);
      const wM = (box.x2 - box.x1) / 1000, dM = (box.y2 - box.y1) / 1000;
      const floorGeo = new THREE.PlaneGeometry(wM, dM);
      const floorMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.set((box.x1 + box.x2) / 2 / 1000, floorOffsetM + 0.015, (box.y1 + box.y2) / 2 / 1000);
      _scene3.add(floorMesh);
      _meshes.push(floorMesh);
    });
  }

  // ── 分層半透明邊界線框 (天花板 / 機房 / 下層) ─────────────
  function _addRoomLayers() {
    const lenM = _sceneConfig.lengthMm / 1000;
    const widM = _sceneConfig.widthMm  / 1000;
    
    // 自 index.html 高度輸入框讀取
    const H_plenum = (parseInt(document.getElementById('h_upper').value) || 2400) / 1000;
    const H_room   = (parseInt(document.getElementById('h_room').value) || 3000) / 1000;

    const addZoneBox = (minY, height, color, opacity, name) => {
      const geo = new THREE.BoxGeometry(lenM, height, widM);
      const mat = new THREE.MeshLambertMaterial({
        color: color, transparent: true, opacity: opacity, side: THREE.BackSide, depthWrite: false
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(lenM/2, minY + height/2, widM/2);
      mesh.userData = { layer: name, originY: mesh.position.y };
      _scene3.add(mesh);
      _meshes.push(mesh); // 用於 explode
      
      // 框線
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: color, opacity: opacity * 1.5, transparent: true })
      );
      edges.position.copy(mesh.position);
      edges.userData = { layer: name, originY: mesh.position.y };
      _scene3.add(edges);
      _meshes.push(edges);
    };

    // 2. 機房層 (Room)
    addZoneBox(0, H_room, 0xffffff, 0.03, 'room');
    // 3. 天花板層 (Plenum)
    addZoneBox(H_room, H_plenum, 0x8c8c8c, 0.05, 'ceiling');
  }

  // ── 設備 3D 物件建置 ────────────────────────────────
  // 多樓層分隔板：在每層底部加一層半透明灰色天花板 mesh
  function _buildFloorPlates3D(sortedFloors) {
    if (sortedFloors.length <= 1) return; // 單層不出現天花板
    const lenM = (_sceneConfig?.lengthMm || 20000) / 1000;
    const widM = (_sceneConfig?.widthMm  || 20000) / 1000;
    const plateMat = new THREE.MeshStandardMaterial({
      color: 0x334155, transparent: true, opacity: 0.35, side: THREE.DoubleSide,
    });
    sortedFloors.forEach((f, idx) => {
      if (idx === 0) return; // 第一層不加天花板（那就是地面）
      if (_selectedFloor !== 'all' && String(f.id) !== String(_selectedFloor)) return;
      const yM = _floorYOffset[f.id] ?? 0;
      const geo = new THREE.BoxGeometry(lenM, 0.08, widM);
      const mesh = new THREE.Mesh(geo, plateMat);
      mesh.position.set(lenM / 2, yM, widM / 2);
      mesh.receiveShadow = false;
      mesh.userData.isFloorPlate = true;
      _scene3.add(mesh);
    });
  }

  function _addObject3D(obj) {
    const def = getObjDef(obj.type);
    if (!def) return;
    // dim/note/zone 是純 2D 標註/區域劃分，3D 體積模型不需要呈現（P2）；
    // room 有自己專屬的牆體建構流程（_buildRoomWalls3D，R2），不走這裡
    if (obj.type === 'dim' || obj.type === 'note' || obj.type === 'zone' || obj.type === 'room') return;

    const H_room   = (parseInt(document.getElementById('h_room').value) || 3000) / 1000;
    const H_plenum = (parseInt(document.getElementById('h_upper').value) || 2400) / 1000;

    const xM = obj.x / 1000;
    const zM = obj.y / 1000;
    const wM = obj.w / 1000;
    const dM = obj.d / 1000;
    const hM = (obj.h || OBJ_HEIGHT[obj.type] || 2000) / 1000;

    const customDefCol = (typeof getObjDef === 'function' && getObjDef(obj.type)?.isCustom) ? getObjDef(obj.type).color : null;
    const color3d = OBJ_COLOR_3D[obj.type] || (customDefCol ? new THREE.Color(customDefCol).getHex() : 0x1e293b);
    const edge3d  = OBJ_EDGE_3D[obj.type]  || 0x475569;

    const elevM = (obj.elevation || 0) / 1000;
    // 樓層 Y 偏移：該物件所在樓層累積高度
    const floorOffsetM = (_floorYOffset && obj.floor != null) ? (_floorYOffset[obj.floor] ?? 0) : 0;

    if (obj.type === 'raised_floor') {
      _addRaisedFloor3D(obj, floorOffsetM);
      return;
    }
    if (obj.type === 'perf_tile') {
      _addPerfTile3D(obj, floorOffsetM);
      return;
    }
    if (obj.type === 'ramp' || obj.type === 'step') {
      _addRampOrStep3D(obj, floorOffsetM);
      return;
    }

    // 高架地板墊高（F2：位於 raised_floor 內的設備自動墊高，除非 onRaisedFloor === false）
    const rfElevM = (typeof getEffectiveRaisedFloorHeightMm === 'function')
      ? (getEffectiveRaisedFloorHeightMm(obj, _state.objects) / 1000)
      : 0;

    // 若物件位於貨櫃內部，自動將其底座抬高至貨櫃內地板（+60mm）
    let ctnElevM = 0;
    if (obj.type !== 'container20' && obj.type !== 'container40' && obj.type !== 'pillar' && obj.type !== 'wall' && obj.type !== 'room') {
      const ctn = (state.objects || []).find(c =>
        (c.type === 'container20' || c.type === 'container40') &&
        (c.floor == null || obj.floor == null || c.floor === obj.floor) &&
        Math.abs(obj.x - c.x) <= (c.w || 6100) / 2 && Math.abs(obj.y - c.y) <= (c.d || 2440) / 2
      );
      if (ctn) ctnElevM = ((ctn.elevation || 0) + 60) / 1000;
    }

    let yM = floorOffsetM + ctnElevM + rfElevM + elevM + hM / 2;
    if (obj.type === 'row_manifold') yM = floorOffsetM + ctnElevM + rfElevM + elevM; // elevation＝管中心
    if (obj.type === 'valve') {
      // 若閥件位於管線上，強制對齊該管線的 3D 中心高程，避免脫離管線
      let pipeElevM = elevM;
      const onPipe = (_state.objects || []).find(p => {
        if (p.type !== 'pipe' || !Array.isArray(p.points) || p.points.length < 2) return false;
        if (p.floor != null && obj.floor != null && String(p.floor) !== String(obj.floor)) return false;
        for (let s = 0; s < p.points.length - 1; s++) {
          const a = p.points[s], b = p.points[s + 1];
          const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
          if (l2 < 1) continue;
          const u = Math.max(0, Math.min(1, ((obj.x - a.x) * dx + (obj.y - a.y) * dy) / l2));
          if (Math.hypot(obj.x - (a.x + u * dx), obj.y - (a.y + u * dy)) < 350) return true;
        }
        return false;
      });
      if (onPipe) {
        pipeElevM = (onPipe.elevation != null && isFinite(onPipe.elevation))
          ? (onPipe.elevation / 1000)
          : ((onPipe.pipeType === 'chws' || onPipe.pipeType === 'cdws') ? (H_room * 0.85) : (H_room * 0.78));
      }
      yM = floorOffsetM + ctnElevM + pipeElevM;
    }

    // 1. 特殊：通道隔間
    if (obj.type === 'hot_contain') {
      _addContainment3D(obj, xM, zM, wM, dM, hM, floorOffsetM + ctnElevM + rfElevM);
      return;
    }

    // 2. 特殊：高架走線架（P5-3：抬到天花板夾層 H_room ~ H_room+H_plenum 之間）
    if (obj.type === 'busduct') {
      _addBusduct3D(obj, xM, zM, wM, dM, H_room + H_plenum / 2);
      return;
    }

    // 3. 特殊：工程折線管路 Pipe（依 points[] 建立 3D 圓柱與彎頭系統）
    if (obj.type === 'pipe') {
      _addPipe3D(obj, floorOffsetM, H_room);
      return;
    }

    // 4. 特殊：電力 Cable Tray 電纜橋架（依 points[] 建立 U 型槽架／梯架）
    if (obj.type === 'cable_tray') {
      _addCableTray3D(obj, floorOffsetM, H_room);
      return;
    }

    // 5. 特殊：電力 Busway 匯流排（依 points[] 建立封閉金屬母線槽 + 直角轉彎接頭）
    if (obj.type === 'busway') {
      _addBusway3D(obj, floorOffsetM, H_room);
      return;
    }

    // 5b. 特殊：空調風管 Duct（依 points[] 建立矩形或圓形風管實體 + 法蘭 + 異徑大小頭）
    if (obj.type === 'duct') {
      _addDuct3D(obj, floorOffsetM, H_room);
      return;
    }

    // 6. 特殊：Busway 插接箱 (Tap-off Box)
    if (obj.type === 'busway_tap') {
      _addBuswayTap3D(obj, xM, zM, wM, dM, hM, yM, obj.rot || 0);
      return;
    }

    // 建立通用設備容器組
    // V1.3：全程式統一「正面＝本地 -y（2D）＝本地 -z（3D）」。models3d 裡部分模型
    // 是把正面做在 +z（見 FRONT_PLUS_Z），這裡多轉 180° 對齊，不必逐一改模型幾何。
    const objGroup = new THREE.Group();
    objGroup.position.set(xM, yM, zM);
    objGroup.rotation.y = -(obj.rot || 0) * Math.PI / 180 + (FRONT_PLUS_Z.has(obj.type) ? Math.PI : 0);
    
    // 註冊 layer 屬性以便 Explode（高處屋頂／箱頂平板歸為 ceiling 層並半透明，避免遮擋內部設備）
    const isOverheadPlate = obj.type === 'pillar' && (obj.elevation || 0) >= 1800 && (obj.h || 0) <= 500 && (obj.w || 0) * (obj.d || 0) >= 2000000;
    objGroup.userData = { layer: isOverheadPlate ? 'ceiling' : 'room', originY: yM, objId: obj.id };

    if (obj.type === 'rack' || obj.type === 'netrack') {
      _buildRackModel(objGroup, obj, wM, dM, hM, color3d, edge3d);
    } else if (obj.type === 'cdu') {
      _buildCduModel(objGroup, obj, wM, dM, hM, color3d, edge3d);
    } else if (obj.type === 'crac') {
      _buildCracModel(objGroup, obj, wM, dM, hM, color3d, edge3d);
    } else if (obj.type === 'container20' || obj.type === 'container40') {
      Models3D.buildContainer(objGroup, obj, wM, dM, hM);
    } else if (obj.type === 'fanwall') {
      const res = Models3D.buildFanwall(objGroup, obj, wM, dM, hM);
      if (res.fans) _fans3d.push(...res.fans);
    } else if (obj.type === 'sidecar') {
      Models3D.buildSidecar(objGroup, obj, wM, dM, hM);
    } else if (obj.type === 'inrow') {
      Models3D.buildInrow(objGroup, obj, wM, dM, hM);
    } else if (obj.type === 'genset') {
      Models3D.buildGenset(objGroup, obj, wM, dM, hM);
    } else if (obj.type === 'chiller') {
      const res = Models3D.buildChiller(objGroup, obj, wM, dM, hM);
      if (res.fans) _fans3d.push(...res.fans);
    } else if (obj.type === 'drycooler') {
      const res = Models3D.buildDrycooler(objGroup, obj, wM, dM, hM);
      if (res.fans) _fans3d.push(...res.fans);
    } else if (obj.type === 'cooling_tower') {
      const res = Models3D.buildCoolingTower(objGroup, obj, wM, dM, hM);
      if (res && res.fans) _fans3d.push(...res.fans);
    } else if (obj.type === 'pump_station') {
      Models3D.buildPumpStation(objGroup, obj, wM, dM, hM);
    } else if (obj.type === 'plate_hex') {
      Models3D.buildPlateHex(objGroup, obj, wM, dM, hM);
    } else if (obj.type === 'buffer_tank' || obj.type === 'tank') {
      Models3D.buildBufferTank(objGroup, obj, wM, dM, hM);
    } else if (obj.type === 'transformer') {
      Models3D.buildTransformer(objGroup, obj, wM, dM, hM);
    } else if (obj.type === 'ups') {
      Models3D.buildUps(objGroup, obj, wM, dM, hM);
    } else if (obj.type === 'battery') {
      Models3D.buildBattery(objGroup, obj, wM, dM, hM);
    } else if (obj.type === 'pdu') {
      Models3D.buildPdu(objGroup, obj, wM, dM, hM);
    } else if (obj.type === 'firecab') {
      Models3D.buildFireCab(objGroup, obj, wM, dM, hM);
    } else if (obj.type === 'row_manifold') {
      Models3D.buildRowManifold(objGroup, obj, wM, dM, hM);
    } else if (obj.type === 'l2a_cdu') {
      Models3D.buildL2aCdu(objGroup, obj, wM, dM, hM);
    } else if (obj.type === 'valve') {
      Models3D.buildValve(objGroup, obj, wM, dM, hM);
    } else if (typeof IfcImport !== 'undefined' && IfcImport.buildObjectMesh3D && IfcImport.buildObjectMesh3D(THREE, objGroup, obj, color3d, edge3d, { transparent: isOverheadPlate })) {
      // P2-6b：使用非標準 IFC 構件的原始 3D 網格幾何
    } else {
      // 通用箱體（netrack/tank/firecab/door/pillar/wall 等目前沒有專屬精細模型）
      const geo = new THREE.BoxGeometry(wM, hM, dM);
      const mat = new THREE.MeshStandardMaterial({
        color: color3d, roughness: 0.6, metalness: 0.3,
        transparent: isOverheadPlate, opacity: isOverheadPlate ? 0.16 : 1, depthWrite: !isOverheadPlate
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = !isOverheadPlate;
      mesh.receiveShadow = true;
      mesh.userData = { objId: obj.id };
      objGroup.add(mesh);

      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: edge3d, transparent: true, opacity: 0.6 })
      );
      objGroup.add(edges);
    }

    _scene3.add(objGroup);
    _meshes.push(objGroup); // 存入 explode 清單

    if (typeof Nozzles !== 'undefined') {
      const nozs = Nozzles.getEffectiveNozzles(obj);
      if (nozs.length) {
        nozs.forEach(nz => {
          const p = Nozzles.nozzleWorldPos(obj, nz);
          const rM = Math.max(0.035, Math.min(0.12, (nz.dnMm || 100) / 2000));
          const lenM = 0.14;
          const col = nz.flowDir === 'in' ? 0x38bdf8 : (nz.flowDir === 'out' ? 0xf87171 : 0xfbbf24);
          const stubGeo = new THREE.CylinderGeometry(rM, rM, lenM, 12);
          const stubMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.6 });
          const stub = new THREE.Mesh(stubGeo, stubMat);
          const dir = new THREE.Vector3(p.dirX || 0, p.dirZ || 0, p.dirY || 0);
          if (dir.lengthSq() > 0.001) {
            dir.normalize();
            stub.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
          } else {
            dir.set(0, 1, 0);
          }
          stub.position.set(p.x / 1000 + dir.x * (lenM * 0.5), p.z / 1000 + dir.y * (lenM * 0.5), p.y / 1000 + dir.z * (lenM * 0.5));
          _scene3.add(stub);
        });
      }
    }

    // 漂浮 3D 識別標籤徽章 (Type + Label)
    const nonLabelTypes = ['pillar', 'wall', 'door', 'dim', 'note', 'zone', 'hot_contain', 'busduct', 'pipe'];
    if (!nonLabelTypes.includes(obj.type)) {
      _addLabel3D(obj, xM, yM + hM/2 + 0.22, zM, obj.layer || 'room');
    }
  }

  // ── P5-1：InstancedMesh 簡化模型（主箱體＋前面板色條），依類型分組 ──
  // 每個類型各建兩個 InstancedMesh（body/strip），用單位方塊配合每個實例
  // 自己的 scale/position/rotation 矩陣，不需要為每種尺寸另建 geometry。
  // 不投影陰影、不做點擊 raycast、不掛浮動標籤——這些都是刻意的效能取捨，
  // 只有在物件數超過 DETAIL_THRESHOLD 時才會啟用這條路徑。
  function _buildInstancedObjects(objects) {
    if (!objects.length) return;
    const byType = {};
    objects.forEach(o => { (byType[o.type] = byType[o.type] || []).push(o); });

    const unitGeo = new THREE.BoxGeometry(1, 1, 1);
    const dummy = new THREE.Object3D();

    Object.entries(byType).forEach(([type, objs]) => {
      const defaultColor = OBJ_COLOR_3D[type] || 0x1e293b;
      const defaultEdge = OBJ_EDGE_3D[type] || 0x475569;
      
      // 使用白色材質作為基礎，setColorAt 才能正確染色
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.3 });
      const stripMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

      const bodyMesh = new THREE.InstancedMesh(unitGeo, bodyMat, objs.length);
      const stripMesh = new THREE.InstancedMesh(unitGeo, stripMat, objs.length);
      bodyMesh.userData = { layer: 'room', isEquipInstanced: true };
      stripMesh.userData = { layer: 'room', isEquipInstanced: true };

      objs.forEach((obj, i) => {
        const xM = obj.x / 1000, zM = obj.y / 1000;
        const wM = Math.max(obj.w / 1000, 0.01), dM = Math.max(obj.d / 1000, 0.01);
        const hM = Math.max((obj.h || OBJ_HEIGHT[type] || 2000) / 1000, 0.01);
        const rotY = -(obj.rot || 0) * Math.PI / 180;
        const elevM = (obj.elevation || 0) / 1000;
        const rfElevM = (typeof getEffectiveRaisedFloorHeightMm === 'function')
          ? (getEffectiveRaisedFloorHeightMm(obj, _state.objects) / 1000)
          : 0;
        const floorOffM = (_floorYOffset && obj.floor != null) ? (_floorYOffset[obj.floor] ?? 0) : 0;
        const yM = floorOffM + rfElevM + elevM + hM / 2;

        dummy.position.set(xM, yM, zM);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(wM, hM, dM);
        dummy.updateMatrix();
        bodyMesh.setMatrixAt(i, dummy.matrix);

        // 設定個別機櫃的自訂/預設顏色
        const customColStr = obj.color;
        const cBody = new THREE.Color(defaultColor);
        if (customColStr) {
          cBody.set(customColStr);
        }
        bodyMesh.setColorAt(i, cBody);

        // 前面板色條：用 localToWorld 找出物件前緣的世界座標
        dummy.position.set(xM, yM, zM);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        dummy.updateMatrixWorld(true);
        const stripWorld = dummy.localToWorld(new THREE.Vector3(0, hM * 0.35, -(dM / 2 + 0.008))); // 正面＝-z（略凸出主箱體 8mm 避免 Z-fighting 閃爍）
        dummy.position.copy(stripWorld);
        dummy.scale.set(wM * 0.85, hM * 0.06, 0.016);
        dummy.updateMatrix();
        stripMesh.setMatrixAt(i, dummy.matrix);

        // 前面板色條顏色：使用自訂色（稍微增亮）或預設邊緣色
        const cStrip = new THREE.Color(defaultEdge);
        if (customColStr) {
          cStrip.set(customColStr).multiplyScalar(1.25); // 色條略微增亮 25%
        }
        stripMesh.setColorAt(i, cStrip);

        // 關鍵核心機組仍掛上輕量 3D 浮動銘牌
        if (TYPE_BADGE[type]?.isKey) {
          _addLabel3D(obj, xM, yM + hM / 2 + 0.22, zM, obj.layer || 'room');
        }
      });

      bodyMesh.instanceMatrix.needsUpdate = true;
      if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
      stripMesh.instanceMatrix.needsUpdate = true;
      if (stripMesh.instanceColor) stripMesh.instanceColor.needsUpdate = true;

      _scene3.add(bodyMesh);
      _scene3.add(stripMesh);
      _meshes.push(bodyMesh, stripMesh);
    });
  }

  // ── 建置機架 3D 模型 ── 精細參數化模型（models3d.js）
  function _buildRackModel(group, obj, wM, dM, hM, color3d, edge3d) {
    const res = Models3D.buildRack(group, obj, wM, dM, hM);
    _racks3d.push({ obj, hinge: res.hinge, leds: res.leds });
    if (res.clickMesh) _meshes.push(res.clickMesh);
  }

  // ── 建置 CDU 3D 模型 ── 精細參數化模型（models3d.js）
  function _buildCduModel(group, obj, wM, dM, hM, color3d, edge3d) {
    const res = Models3D.buildCdu(group, obj, wM, dM, hM);
    if (res.clickMesh) _meshes.push(res.clickMesh);
  }

  // ── 建置 CRAC 3D 模型 ──
  function _buildCracModel(group, obj, wM, dM, hM, color3d, edge3d) {
    const cabinetMat = new THREE.MeshStandardMaterial({ color: color3d, roughness: 0.5, metalness: 0.3 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 });
    const gridMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 });

    const mainBox = new THREE.Mesh(new THREE.BoxGeometry(wM, hM, dM), cabinetMat);
    mainBox.castShadow = true;
    mainBox.userData = { objId: obj.id };
    group.add(mainBox);
    _meshes.push(mainBox);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(mainBox.geometry),
      new THREE.LineBasicMaterial({ color: edge3d, transparent: true, opacity: 0.6 })
    );
    group.add(edges);

    // 百葉出風口
    const grillGeo = new THREE.BoxGeometry(wM - 0.1, hM * 0.4, 0.01);
    const grill = new THREE.Mesh(grillGeo, gridMat);
    grill.position.set(0, -hM * 0.2, dM/2 + 0.001);
    group.add(grill);

    // 頂部回風格柵（上回風；原本的圓盤狀風扇外露不符實物，V1.3 移除）
    const topGrille = new THREE.Mesh(new THREE.BoxGeometry(wM - 0.12, 0.012, dM - 0.12), gridMat);
    topGrille.position.set(0, hM / 2 + 0.006, 0);
    group.add(topGrille);
    const slatMat = new THREE.MeshStandardMaterial({ color: 0x5a5b5c, roughness: 0.6, metalness: 0.4 });
    const nSlat = Math.max(4, Math.round((wM - 0.12) / 0.08));
    for (let i = 0; i < nSlat; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.016, dM - 0.14), slatMat);
      slat.position.set(-wM / 2 + 0.06 + (i + 0.5) * (wM - 0.12) / nSlat, hM / 2 + 0.014, 0);
      group.add(slat);
    }
  }

  // ── 建置熱/冷通道隔間 ──
  // P5-3：頂板（Roof）＋兩端端門（End Doors）半透明面板，取代原本單純封閉
  // 的實心箱體——真實機房的冷/熱通道圍封長邊本來就是機架背/正面自己構成
  // 的「牆」，只有頂板跟通道兩端才是圍封本身真正加裝的物理構件。
  function _addContainment3D(obj, xM, zM, wM, dM, hM, baseOffsetM = 0) {
    const isHot = (obj.c_type !== 'cold');
    const color = isHot ? 0xef4444 : 0x3b82f6;

    const mat = new THREE.MeshPhysicalMaterial({
      color, roughness: 0.2, metalness: 0.1, transmission: 0.7, transparent: true, opacity: 0.25, side: THREE.DoubleSide
    });
    const edgeMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.7 });

    const elevM = baseOffsetM + (obj.elevation || 0) / 1000;
    const group = new THREE.Group();
    group.position.set(xM, elevM, zM);
    if (obj.rot) group.rotation.y = -obj.rot * Math.PI / 180;
    group.userData = { layer: obj.layer || 'room', originY: elevM };

    const addPanel = (geo, x, y, z, rotY) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.rotation.y = rotY;
      group.add(mesh);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat);
      edges.position.copy(mesh.position);
      edges.rotation.copy(mesh.rotation);
      group.add(edges);
    };

    // 頂板（跨滿 w×d，貼齊圍封高度）
    addPanel(new THREE.BoxGeometry(wM, 0.04, dM), 0, hM - 0.02, 0, 0);
    // 兩端端門（垂直於長軸 w，跨 d×h）
    addPanel(new THREE.PlaneGeometry(dM, hM), -wM / 2 + 0.005, hM / 2, 0, Math.PI / 2);
    addPanel(new THREE.PlaneGeometry(dM, hM), wM / 2 - 0.005, hM / 2, 0, Math.PI / 2);

    _scene3.add(group);
    _meshes.push(group);
  }

  // ── 建置高架走線架 ──
  function _addBusduct3D(obj, xM, zM, wM, dM, plenumCenterY) {
    const hM = 0.06;
    const geo = new THREE.BoxGeometry(wM, hM, dM);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x1f2937, roughness: 0.5, metalness: 0.7, transparent: true, opacity: 0.85
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(xM, plenumCenterY, zM);
    if (obj.rot) {
      mesh.rotation.y = -obj.rot * Math.PI / 180;
    }
    mesh.userData = { layer: obj.layer || 'ceiling', originY: mesh.position.y };
    _scene3.add(mesh);
    _meshes.push(mesh);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.7 })
    );
    edges.position.copy(mesh.position);
    edges.rotation.copy(mesh.rotation);
    edges.userData = { layer: obj.layer || 'ceiling', originY: mesh.position.y };
    _scene3.add(edges);
    _meshes.push(edges);
  }

  // ── MEP 折線 3D 點展開（高程變化處插入垂直立管節點）與 3D 姿態對齊 ──
  function _expandMepPts3(obj, floorOffsetM, fallbackYM, offsetYM = 0) {
    const out = [];
    for (let i = 0; i < obj.points.length; i++) {
      const pt = obj.points[i];
      const px = pt.x / 1000;
      const pz = pt.y / 1000;
      const py = typeof pt.z === 'number' ? (floorOffsetM + pt.z / 1000 + offsetYM) : fallbackYM;
      if (out.length > 0) {
        const prev = out[out.length - 1];
        const dxz = Math.hypot(px - prev.x, pz - prev.z);
        const dy = Math.abs(py - prev.y);
        if (dxz > 0.005 && dy > 0.005) {
          out.push(new THREE.Vector3(px, prev.y, pz));
        }
        if (Math.hypot(px - out[out.length - 1].x, py - out[out.length - 1].y, pz - out[out.length - 1].z) < 0.002) {
          continue;
        }
      }
      out.push(new THREE.Vector3(px, py, pz));
    }
    return out;
  }

  function _orientGroup3D(obj3, fwd, horizHint) {
    const f = fwd.clone().normalize();
    let right, up;
    if (Math.abs(f.y) < 0.99) {
      const worldUp = new THREE.Vector3(0, 1, 0);
      right = new THREE.Vector3().crossVectors(worldUp, f).normalize();
      up = new THREE.Vector3().crossVectors(f, right).normalize();
    } else {
      const h = (horizHint && Math.hypot(horizHint.x, horizHint.z) > 0.01)
        ? new THREE.Vector3(horizHint.x, 0, horizHint.z).normalize()
        : new THREE.Vector3(0, 0, 1);
      right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), h).normalize();
      up = new THREE.Vector3().crossVectors(f, right).normalize();
    }
    const m = new THREE.Matrix4().makeBasis(right, up, f);
    obj3.quaternion.setFromRotationMatrix(m);
  }

  function _horizHintForSeg(pts3, i) {
    for (let k = i - 1; k >= 0; k--) {
      const d = new THREE.Vector3().subVectors(pts3[k + 1], pts3[k]);
      if (Math.hypot(d.x, d.z) > 0.01) return d;
    }
    for (let k = i + 1; k < pts3.length - 1; k++) {
      const d = new THREE.Vector3().subVectors(pts3[k + 1], pts3[k]);
      if (Math.hypot(d.x, d.z) > 0.01) return d;
    }
    return new THREE.Vector3(0, 0, 1);
  }

  // ── 建立 3D 工程管路模型（圓柱與彎頭系統） ──
  function _addPipe3D(obj, floorOffsetM, H_room) {
    if (!obj.points || obj.points.length < 2) return;

    const PIPE_COLORS = {
      chws:  0x0284c7, // 冷水供水 (亮藍色)
      chwr:  0x0369a1, // 冷水回水 (深藍色)
      cdws:  0x059669, // 冷卻水供水 (翡翠綠)
      cdwr:  0x047857, // 冷卻水回水 (墨綠色)
      tcs_s: 0x06b6d4, // 技術冷卻供水 (青色)
      tcs_r: 0xf43f5e, // 技術冷卻回水 (玫紅)
      htfw_s: 0xfb923c, // 高溫設施供水 (淺橙)
      htfw_r: 0xf97316, // 高溫設施回水 (深橙)
      mtfw_s: 0x60a5fa, // 中溫設施供水 (天藍)
      mtfw_r: 0x3b82f6, // 中溫設施回水 (寶藍)
      cable: 0xd97706, // 電纜橋架 (橙色)
      power: 0xdc2626, // 電力幹管 (紅色)
      gas:   0x7c3aed, // 氣體管路 (紫色)
      other: 0x06b6d4, // 其他 (青色)
    };

    const color = PIPE_COLORS[obj.pipeType] || 0x06b6d4;
    const diamMm = Math.max(20, obj.diamMm || 100);
    const radiusM = diamMm / 2000;

    let elevM;
    if (obj.elevation != null && isFinite(obj.elevation)) {
      elevM = obj.elevation / 1000;
    } else {
      const chwsR = typeof assume === 'function' ? assume('pipeElevChwsRatio') : 0.85;
      const otherR = typeof assume === 'function' ? assume('pipeElevOtherRatio') : 0.78;
      elevM = (obj.pipeType === 'chws' || obj.pipeType === 'cdws') ? (H_room * chwsR) : (H_room * otherR);
    }
    const yM = floorOffsetM + elevM;

    const pipeGroup = new THREE.Group();
    pipeGroup.userData = { layer: 'pipe', originY: yM, objId: obj.id, isPipe: true };

    const mat = new THREE.MeshStandardMaterial({
      color: color,
      roughness: 0.35,
      metalness: 0.65,
    });
    const fittingMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.25,
      metalness: 0.85,
    });

    const pts3 = _expandMepPts3(obj, floorOffsetM, yM, 0);
    const nPts = pts3.length;
    // 計算每個轉彎節點的退縮距離與彎頭切點（1.5D 弧形彎頭）
    const trimStart = new Array(nPts - 1).fill(0);
    const trimEnd = new Array(nPts - 1).fill(0);

    // 異徑大小頭 (Reducer) 退縮與圓台幾何
    const redInfo = _mepReducerMap ? _mepReducerMap.get(String(obj.id)) : null;
    const _addPipeReducer = (pJoin, pLarge, rSmall, dirToSmall) => {
      const lenM = pJoin.distanceTo(pLarge);
      if (lenM < 0.02) return;
      const coneGeo = new THREE.CylinderGeometry(rSmall, radiusM, lenM, 16);
      const cone = new THREE.Mesh(coneGeo, mat);
      cone.position.copy(pLarge).lerp(pJoin, 0.5);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirToSmall);
      cone.castShadow = true; cone.receiveShadow = true;
      pipeGroup.add(cone);
      [ { pos: pLarge, r: radiusM }, { pos: pJoin, r: rSmall } ].forEach(end => {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(end.r * 1.18, end.r * 1.18, Math.max(0.025, end.r * 0.45), 14), fittingMat);
        ring.position.copy(end.pos);
        ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirToSmall);
        pipeGroup.add(ring);
      });
    };
    if (redInfo?.start && nPts >= 2) {
      const lenM = redInfo.start.lenMm / 1000;
      const d = new THREE.Vector3().subVectors(pts3[0], pts3[1]);
      if (d.length() > lenM + 0.02) {
        d.normalize();
        trimStart[0] = Math.max(trimStart[0], lenM);
        _addPipeReducer(pts3[0], pts3[0].clone().addScaledVector(d, -lenM), redInfo.start.sizeSmall / 2000, d);
      }
    }
    if (redInfo?.end && nPts >= 2) {
      const lenM = redInfo.end.lenMm / 1000;
      const d = new THREE.Vector3().subVectors(pts3[nPts - 1], pts3[nPts - 2]);
      if (d.length() > lenM + 0.02) {
        d.normalize();
        trimEnd[nPts - 2] = Math.max(trimEnd[nPts - 2], lenM);
        _addPipeReducer(pts3[nPts - 1], pts3[nPts - 1].clone().addScaledVector(d, -lenM), redInfo.end.sizeSmall / 2000, d);
      }
    }

    // 相接管線端點自動彎頭與異徑大小頭（跨物件 90° 轉折或不同管徑連接）
    if (_state && Array.isArray(_state.objects) && nPts >= 2) {
      const _drawEndJunction = (isStart) => {
        const endPt = isStart ? pts3[0] : pts3[nPts - 1];
        const adjPt = isStart ? pts3[1] : pts3[nPts - 2];
        const myVec = new THREE.Vector3().subVectors(adjPt, endPt);
        const myLen = myVec.length();
        if (myLen < 0.01) return;
        const myDir = myVec.clone().normalize();
        for (const other of _state.objects) {
          if (!other || sameId(other.id, obj.id) || other.type !== 'pipe') continue;
          if ((other.floor ?? 0) !== (obj.floor ?? 0)) continue;
          if (!Array.isArray(other.points) || other.points.length < 2) continue;
          const oFlOff = (_floorYOffset && other.floor != null) ? (_floorYOffset[other.floor] ?? 0) : 0;
          const oElev = (other.elevation != null && isFinite(other.elevation)) ? other.elevation / 1000 : elevM;
          const oPts3 = _expandMepPts3(other, oFlOff, oFlOff + oElev, 0);
          if (oPts3.length < 2) continue;
          let oEnd = null, oAdj = null;
          if (oPts3[0].distanceTo(endPt) < 0.12) {
            oEnd = oPts3[0]; oAdj = oPts3[1];
          } else if (oPts3[oPts3.length - 1].distanceTo(endPt) < 0.12) {
            oEnd = oPts3[oPts3.length - 1]; oAdj = oPts3[oPts3.length - 2];
          }
          if (!oEnd || !oAdj) continue;
          const oVec = new THREE.Vector3().subVectors(oAdj, oEnd);
          const oLen = oVec.length();
          if (oLen < 0.01) continue;
          const oDir = oVec.clone().normalize();
          const oRadiusM = Math.max(20, other.diamMm || 100) / 2000;
          const vIn = oDir.clone().negate();
          const dot = Math.max(-0.99, Math.min(0.99, vIn.dot(myDir)));
          if (dot < 0.98) {
            const bendR = Math.max(Math.max(radiusM, oRadiusM) * 2.2, 0.08);
            const trim = Math.min(myLen * 0.42, oLen * 0.42, bendR);
            if (isStart) trimStart[0] = Math.max(trimStart[0], trim);
            else trimEnd[nPts - 2] = Math.max(trimEnd[nPts - 2], trim);
            if (String(obj.id) < String(other.id)) {
              const elbowR = Math.min(radiusM, oRadiusM);
              const pIn = endPt.clone().addScaledVector(oDir, trim);
              const pOut = endPt.clone().addScaledVector(myDir, trim);
              const curve = new THREE.QuadraticBezierCurve3(pIn, endPt, pOut);
              const elbowMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, elbowR * 1.03, 14, false), mat);
              elbowMesh.castShadow = true; elbowMesh.receiveShadow = true;
              pipeGroup.add(elbowMesh);
              const ringGeo = new THREE.CylinderGeometry(elbowR * 1.18, elbowR * 1.18, Math.max(0.025, elbowR * 0.45), 14);
              [{ pos: pIn, dir: vIn }, { pos: pOut, dir: myDir }].forEach(end => {
                const ring = new THREE.Mesh(ringGeo, fittingMat);
                ring.position.copy(end.pos);
                ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.dir);
                pipeGroup.add(ring);
              });
              // 若兩管管徑不同，於較大管側接一段大小頭
              if (Math.abs(radiusM - oRadiusM) > 0.003) {
                const redLen = Math.min(0.25, (radiusM > oRadiusM ? myLen : oLen) * 0.25);
                if (redLen >= 0.03) {
                  if (radiusM > oRadiusM) {
                    const pLarge = endPt.clone().addScaledVector(myDir, trim + redLen);
                    const cone = new THREE.Mesh(new THREE.CylinderGeometry(oRadiusM, radiusM, redLen, 16), mat);
                    cone.position.copy(pOut).lerp(pLarge, 0.5);
                    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), myDir.clone().negate());
                    pipeGroup.add(cone);
                    trimStart[0] = isStart ? Math.max(trimStart[0], trim + redLen) : trimStart[0];
                    if (!isStart) trimEnd[nPts - 2] = Math.max(trimEnd[nPts - 2], trim + redLen);
                  } else {
                    const pLarge = endPt.clone().addScaledVector(oDir, trim + redLen);
                    const cone = new THREE.Mesh(new THREE.CylinderGeometry(radiusM, oRadiusM, redLen, 16), mat);
                    cone.position.copy(pIn).lerp(pLarge, 0.5);
                    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), oDir.clone().negate());
                    pipeGroup.add(cone);
                  }
                }
              }
            } else if (oRadiusM < radiusM && Math.abs(radiusM - oRadiusM) > 0.003) {
              const redLen = Math.min(0.25, myLen * 0.25);
              if (redLen >= 0.03) {
                if (isStart) trimStart[0] = Math.max(trimStart[0], trim + redLen);
                else trimEnd[nPts - 2] = Math.max(trimEnd[nPts - 2], trim + redLen);
              }
            }
          }
          break;
        }
      };
      _drawEndJunction(true);
      _drawEndJunction(false);
    }

    for (let i = 1; i < nPts - 1; i++) {
      const pPrev = pts3[i - 1], pCurr = pts3[i], pNext = pts3[i + 1];
      const vIn = new THREE.Vector3().subVectors(pCurr, pPrev);
      const vOut = new THREE.Vector3().subVectors(pNext, pCurr);
      const lIn = vIn.length(), lOut = vOut.length();
      if (lIn < 0.01 || lOut < 0.01) continue;
      vIn.normalize(); vOut.normalize();
      const dot = Math.max(-0.99, Math.min(0.99, vIn.dot(vOut)));
      if (dot > 0.98) continue; // 幾乎直線，不需彎頭

      const bendRadius = Math.max(radiusM * 2.2, 0.08);
      const maxTrim = Math.min(lIn, lOut) * 0.42;
      const trim = Math.min(maxTrim, bendRadius);
      trimEnd[i - 1] = trim;
      trimStart[i] = trim;

      const pIn = pCurr.clone().addScaledVector(vIn, -trim);
      const pOut = pCurr.clone().addScaledVector(vOut, trim);

      // 建立光滑弧形彎頭 (Elbow)
      const curve = new THREE.QuadraticBezierCurve3(pIn, pCurr, pOut);
      const elbowGeo = new THREE.TubeGeometry(curve, 12, radiusM * 1.03, 14, false);
      const elbowMesh = new THREE.Mesh(elbowGeo, mat);
      elbowMesh.castShadow = true; elbowMesh.receiveShadow = true;
      pipeGroup.add(elbowMesh);

      // 彎頭兩端承插接頭環（標示獨立轉彎部件）
      const ringGeo = new THREE.CylinderGeometry(radiusM * 1.18, radiusM * 1.18, Math.max(0.025, radiusM * 0.45), 14);
      [ { pos: pIn, dir: vIn }, { pos: pOut, dir: vOut } ].forEach(end => {
        const ring = new THREE.Mesh(ringGeo, fittingMat);
        ring.position.copy(end.pos);
        ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.dir);
        pipeGroup.add(ring);
      });
    }

    // 繪製退縮後的直線管段
    for (let i = 0; i < nPts - 1; i++) {
      const p1 = pts3[i], p2 = pts3[i + 1];
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const fullLen = dir.length();
      if (fullLen < 0.005 || trimStart[i] + trimEnd[i] >= fullLen - 0.005) continue;
      dir.normalize();

      const sPt = p1.clone().addScaledVector(dir, trimStart[i]);
      const ePt = p2.clone().addScaledVector(dir, -trimEnd[i]);
      const segLen = sPt.distanceTo(ePt);
      if (segLen < 0.005) continue;

      const cylGeo = new THREE.CylinderGeometry(radiusM, radiusM, segLen, 16);
      const cylMesh = new THREE.Mesh(cylGeo, mat);
      cylMesh.position.copy(sPt).lerp(ePt, 0.5);
      cylMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      cylMesh.castShadow = true;
      cylMesh.receiveShadow = true;
      pipeGroup.add(cylMesh);
    }

    _scene3.add(pipeGroup);
    _meshes.push(pipeGroup);
    _pipes3.push(pipeGroup);
  }

  function _buildSweptRectTubeGeo(curve, segs, wM, hM, fixedRight) {
    const hw = wM / 2, hh = hM / 2;
    const rings = [];
    const stripeRings = [];
    const worldUp = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      const pt = curve.getPoint(t);
      const f = curve.getTangent(t).normalize();
      let r;
      if (fixedRight && fixedRight.lengthSq() > 0.5 && Math.abs(f.dot(fixedRight)) < 0.92) {
        r = fixedRight.clone().addScaledVector(f, -f.dot(fixedRight)).normalize();
      } else {
        r = new THREE.Vector3().crossVectors(worldUp, f);
        if (r.lengthSq() < 1e-4) r.set(0, 0, 1);
        r.normalize();
      }
      const u = new THREE.Vector3().crossVectors(f, r).normalize();
      rings.push([
        pt.clone().addScaledVector(r, -hw).addScaledVector(u, -hh),
        pt.clone().addScaledVector(r,  hw).addScaledVector(u, -hh),
        pt.clone().addScaledVector(r,  hw).addScaledVector(u,  hh),
        pt.clone().addScaledVector(r, -hw).addScaledVector(u,  hh),
      ]);
      const sw = wM * 0.175;
      stripeRings.push([
        pt.clone().addScaledVector(r, -sw).addScaledVector(u, hh + 0.004),
        pt.clone().addScaledVector(r,  sw).addScaledVector(u, hh + 0.004),
      ]);
    }
    const pos = [];
    for (let k = 0; k < segs; k++) {
      const a = rings[k], b = rings[k + 1];
      for (let s = 0; s < 4; s++) {
        const s2 = (s + 1) % 4;
        pos.push(
          a[s].x, a[s].y, a[s].z, b[s].x, b[s].y, b[s].z, b[s2].x, b[s2].y, b[s2].z,
          a[s].x, a[s].y, a[s].z, b[s2].x, b[s2].y, b[s2].z, a[s2].x, a[s2].y, a[s2].z
        );
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();

    const sPos = [];
    for (let k = 0; k < segs; k++) {
      const a = stripeRings[k], b = stripeRings[k + 1];
      sPos.push(
        a[0].x, a[0].y, a[0].z, b[0].x, b[0].y, b[0].z, b[1].x, b[1].y, b[1].z,
        a[0].x, a[0].y, a[0].z, b[1].x, b[1].y, b[1].z, a[1].x, a[1].y, a[1].z
      );
    }
    const stripeGeo = new THREE.BufferGeometry();
    stripeGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
    stripeGeo.computeVertexNormals();
    return { geo, stripeGeo };
  }

  function _drawBoxEndJunction(obj, pts3, trimStart, trimEnd, wM, hM, elevM, group, addSliceFn, ductMats) {
    if (!_state || !Array.isArray(_state.objects) || pts3.length < 2) return;
    const nPts = pts3.length;
    const _check = (isStart) => {
      const endPt = isStart ? pts3[0] : pts3[nPts - 1];
      const adjPt = isStart ? pts3[1] : pts3[nPts - 2];
      const myVec = new THREE.Vector3().subVectors(adjPt, endPt);
      const myLen = myVec.length();
      if (myLen < 0.02) return;
      const myDir = myVec.clone().normalize();
      for (const other of _state.objects) {
        if (!other || sameId(other.id, obj.id) || other.type !== obj.type) continue;
        if ((other.floor ?? 0) !== (obj.floor ?? 0)) continue;
        if (!Array.isArray(other.points) || other.points.length < 2) continue;
        const oFlOff = (_floorYOffset && other.floor != null) ? (_floorYOffset[other.floor] ?? 0) : 0;
        const oElev = (other.elevation != null && isFinite(other.elevation)) ? other.elevation / 1000 : elevM;
        const oCenterOff = obj.type === 'cable_tray' ? ((other.h || 100) / 2000) : 0;
        const oPts3 = _expandMepPts3(other, oFlOff, oFlOff + oElev, oCenterOff);
        if (oPts3.length < 2) continue;
        let oEnd = null, oAdj = null;
        if (oPts3[0].distanceTo(endPt) < 0.12) { oEnd = oPts3[0]; oAdj = oPts3[1]; }
        else if (oPts3[oPts3.length - 1].distanceTo(endPt) < 0.12) { oEnd = oPts3[oPts3.length - 1]; oAdj = oPts3[oPts3.length - 2]; }
        if (!oEnd || !oAdj) continue;
        const oVec = new THREE.Vector3().subVectors(oAdj, oEnd);
        const oLen = oVec.length();
        if (oLen < 0.02) continue;
        const oDir = oVec.clone().normalize();
        const vIn = oDir.clone().negate();
        if (vIn.dot(myDir) >= 0.98) continue;
        const trim = Math.min(myLen * 0.42, oLen * 0.42, Math.max(wM, hM) * 0.72);
        if (isStart) trimStart[0] = Math.max(trimStart[0], trim);
        else trimEnd[nPts - 2] = Math.max(trimEnd[nPts - 2], trim);
        if (String(obj.id) < String(other.id)) {
          const pIn = endPt.clone().addScaledVector(oDir, trim);
          const pOut = endPt.clone().addScaledVector(myDir, trim);
          const isVertTurn = Math.abs(vIn.y) > 0.5 || Math.abs(myDir.y) > 0.5;
          const turnHoriz = Math.hypot(vIn.x, vIn.z) > 0.1
            ? new THREE.Vector3(vIn.x, 0, vIn.z).normalize()
            : new THREE.Vector3(myDir.x, 0, myDir.z).normalize();
          const fixedRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), turnHoriz).normalize();
          const curve = new THREE.QuadraticBezierCurve3(pIn, endPt, pOut);
          if (ductMats) {
            const { geo, stripeGeo } = _buildSweptRectTubeGeo(curve, 10, wM, hM, isVertTurn ? fixedRight : null);
            const mBody = ductMats.metalMat.clone(); mBody.side = THREE.DoubleSide;
            const mStripe = ductMats.stripeMat.clone(); mStripe.side = THREE.DoubleSide;
            const bodyMesh = new THREE.Mesh(geo, mBody);
            bodyMesh.castShadow = true; bodyMesh.receiveShadow = true;
            group.add(bodyMesh, new THREE.Mesh(stripeGeo, mStripe));
          } else {
            for (let s = 0; s < 4; s++) {
              const a = curve.getPoint(s / 4), b = curve.getPoint((s + 1) / 4);
              const segD = new THREE.Vector3().subVectors(b, a);
              const segL = segD.length();
              if (segL < 0.01) continue;
              const sg = new THREE.Group();
              sg.position.copy(a).lerp(b, 0.5);
              if (isVertTurn && fixedRight.lengthSq() > 0.5) {
                const f = segD.clone().normalize();
                const u = new THREE.Vector3().crossVectors(f, fixedRight).normalize();
                sg.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(fixedRight, u, f));
              } else {
                _orientGroup3D(sg, segD, turnHoriz);
              }
              addSliceFn(sg, segL);
              group.add(sg);
            }
          }
        }
        break;
      }
    };
    _check(true);
    _check(false);
  }

  // ── 建立 3D Cable Tray 電纜橋架模型（U型側板 + 梯型橫檔） ──
  function _addCableTray3D(obj, floorOffsetM, H_room) {
    if (!obj.points || obj.points.length < 2) return;

    const TRAY_COLORS = {
      power: 0xf97316, // 強電 (亮橘)
      elv:   0x06b6d4, // 弱電 (青藍)
      fiber: 0xeab308, // 光纖 (黃)
    };
    const color = TRAY_COLORS[obj.traySystem] || 0xf97316;
    const wM = Math.max(0.1, (obj.widthMm || 600) / 1000);
    const hM = Math.max(0.05, (obj.h || 100) / 1000);
    const wallT = 0.015;
    const defTrayM = (typeof assume === 'function' ? assume('trayElevMm') : 2600) / 1000;
    const elevM = (obj.elevation != null && isFinite(obj.elevation)) ? (obj.elevation / 1000) : defTrayM;
    const yM = floorOffsetM + elevM + hM / 2;

    const trayGroup = new THREE.Group();
    trayGroup.userData = { layer: 'ceiling', originY: yM, objId: obj.id, isPipe: true };

    const railMat = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.7 });
    const fittingMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.8 });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.5, metalness: 0.6 });

    const pts3 = _expandMepPts3(obj, floorOffsetM, yM, hM / 2);
    const nPts = pts3.length;
    const trimStart = new Array(nPts - 1).fill(0);
    const trimEnd = new Array(nPts - 1).fill(0);

    // 1. 轉彎節點自動生成斜接彎頭組件（含水平轉彎與垂直升降彎頭）
    for (let i = 1; i < nPts - 1; i++) {
      const pPrev = pts3[i - 1], pCurr = pts3[i], pNext = pts3[i + 1];
      const vIn = new THREE.Vector3().subVectors(pCurr, pPrev);
      const vOut = new THREE.Vector3().subVectors(pNext, pCurr);
      const lIn = vIn.length(), lOut = vOut.length();
      if (lIn < 0.05 || lOut < 0.05) continue;
      vIn.normalize(); vOut.normalize();
      if (vIn.dot(vOut) > 0.98) continue;

      const trim = Math.min(Math.min(lIn, lOut) * 0.42, wM * 0.72);
      trimEnd[i - 1] = trim;
      trimStart[i] = trim;

      const pIn = pCurr.clone().addScaledVector(vIn, -trim);
      const pOut = pCurr.clone().addScaledVector(vOut, trim);
      const halfW = wM / 2;
      const hint = _horizHintForSeg(pts3, i);
      const isVertTurn = Math.abs(vIn.y) > 0.5 || Math.abs(vOut.y) > 0.5;
      const turnHoriz = Math.hypot(vIn.x, vIn.z) > 0.1
        ? new THREE.Vector3(vIn.x, 0, vIn.z).normalize()
        : (Math.hypot(vOut.x, vOut.z) > 0.1 ? new THREE.Vector3(vOut.x, 0, vOut.z).normalize() : hint.clone().setY(0).normalize());
      const fixedRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), turnHoriz).normalize();

      // 彎頭斜切段（以二次貝茲曲線等分為 4 段細分形成滑順 3D 彎頭）
      const curve = new THREE.QuadraticBezierCurve3(pIn, pCurr, pOut);
      const subN = 4;
      for (let s = 0; s < subN; s++) {
        const a = curve.getPoint(s / subN);
        const b = curve.getPoint((s + 1) / subN);
        const segD = new THREE.Vector3().subVectors(b, a);
        const segL = segD.length();
        if (segL < 0.01) continue;
        const sg = new THREE.Group();
        sg.position.copy(a).lerp(b, 0.5);
        if (isVertTurn && fixedRight.lengthSq() > 0.5) {
          const f = segD.clone().normalize();
          const u = new THREE.Vector3().crossVectors(f, fixedRight).normalize();
          sg.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(fixedRight, u, f));
        } else {
          _orientGroup3D(sg, segD, hint);
        }

        const sGeo = new THREE.BoxGeometry(wallT * 1.2, hM, segL + 0.005);
        const lRail = new THREE.Mesh(sGeo, railMat);
        lRail.position.set(-halfW + wallT / 2, 0, 0);
        const rRail = new THREE.Mesh(sGeo, railMat);
        rRail.position.set(halfW - wallT / 2, 0, 0);
        sg.add(lRail, rRail);
        if (obj.trayType === 'solid') {
          const bot = new THREE.Mesh(new THREE.BoxGeometry(wM, wallT, segL + 0.005), baseMat);
          bot.position.set(0, -hM / 2 + wallT / 2, 0);
          sg.add(bot);
        } else {
          const rung = new THREE.Mesh(new THREE.BoxGeometry(wM - wallT * 2, wallT, 0.03), baseMat);
          rung.position.set(0, -hM / 2 + wallT / 2, 0);
          sg.add(rung);
        }
        trayGroup.add(sg);
      }

      // 彎頭兩端金屬連接壓片（Coupler Plate）
      [ { pos: pIn, dir: vIn }, { pos: pOut, dir: vOut } ].forEach(end => {
        const coupler = new THREE.Mesh(new THREE.BoxGeometry(wM + 0.02, hM + 0.01, 0.035), fittingMat);
        coupler.position.copy(end.pos);
        _orientGroup3D(coupler, end.dir, hint);
        trayGroup.add(coupler);
      });
    }

    // 預先套用橋架異徑大小頭退縮距離
    const trayRed = _mepReducerMap ? _mepReducerMap.get(String(obj.id)) : null;
    if (trayRed?.start && nPts >= 2) {
      const lenM = trayRed.start.lenMm / 1000;
      if (pts3[0].distanceTo(pts3[1]) > lenM + 0.02) trimStart[0] = Math.max(trimStart[0], lenM);
    }
    if (trayRed?.end && nPts >= 2) {
      const lenM = trayRed.end.lenMm / 1000;
      if (pts3[nPts - 1].distanceTo(pts3[nPts - 2]) > lenM + 0.02) trimEnd[nPts - 2] = Math.max(trimEnd[nPts - 2], lenM);
    }

    _drawBoxEndJunction(obj, pts3, trimStart, trimEnd, wM, hM, elevM, trayGroup, (sg, segL) => {
      const sGeo = new THREE.BoxGeometry(wallT * 1.2, hM, segL + 0.005);
      const lRail = new THREE.Mesh(sGeo, railMat);
      lRail.position.set(-wM / 2 + wallT / 2, 0, 0);
      const rRail = new THREE.Mesh(sGeo, railMat);
      rRail.position.set(wM / 2 - wallT / 2, 0, 0);
      sg.add(lRail, rRail);
      if (obj.trayType === 'solid') {
        const bot = new THREE.Mesh(new THREE.BoxGeometry(wM, wallT, segL + 0.005), baseMat);
        bot.position.set(0, -hM / 2 + wallT / 2, 0);
        sg.add(bot);
      } else {
        const rung = new THREE.Mesh(new THREE.BoxGeometry(wM - wallT * 2, wallT, 0.03), baseMat);
        rung.position.set(0, -hM / 2 + wallT / 2, 0);
        sg.add(rung);
      }
    });

    // 2. 退縮後的直線橋架段（支援水平與垂直立管段）
    for (let i = 0; i < nPts - 1; i++) {
      const p1 = pts3[i], p2 = pts3[i + 1];
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const fullLen = dir.length();
      if (fullLen < 0.01 || trimStart[i] + trimEnd[i] >= fullLen - 0.01) continue;
      dir.normalize();

      const sPt = p1.clone().addScaledVector(dir, trimStart[i]);
      const ePt = p2.clone().addScaledVector(dir, -trimEnd[i]);
      const len = sPt.distanceTo(ePt);
      if (len < 0.01) continue;

      const segGroup = new THREE.Group();
      segGroup.position.copy(sPt).lerp(ePt, 0.5);
      _orientGroup3D(segGroup, dir, _horizHintForSeg(pts3, i));

      const sideGeo = new THREE.BoxGeometry(wallT, hM, len);
      const leftRail = new THREE.Mesh(sideGeo, railMat);
      leftRail.position.set(-wM / 2 + wallT / 2, 0, 0);
      leftRail.castShadow = true; leftRail.receiveShadow = true;

      const rightRail = new THREE.Mesh(sideGeo, railMat);
      rightRail.position.set(wM / 2 - wallT / 2, 0, 0);
      rightRail.castShadow = true; rightRail.receiveShadow = true;

      segGroup.add(leftRail, rightRail);

      if (obj.trayType === 'solid') {
        const botGeo = new THREE.BoxGeometry(wM, wallT, len);
        const botMesh = new THREE.Mesh(botGeo, baseMat);
        botMesh.position.set(0, -hM / 2 + wallT / 2, 0);
        botMesh.receiveShadow = true;
        segGroup.add(botMesh);
      } else {
        const rungStep = 0.35;
        const count = Math.max(1, Math.floor(len / rungStep));
        const rungGeo = new THREE.BoxGeometry(wM - wallT * 2, wallT, 0.03);
        for (let k = 0; k <= count; k++) {
          const rz = -len / 2 + (k / count) * len;
          const rung = new THREE.Mesh(rungGeo, baseMat);
          rung.position.set(0, -hM / 2 + wallT / 2, rz);
          segGroup.add(rung);
        }
      }
      trayGroup.add(segGroup);
    }

    // 3. 橋架異徑大小頭 (Tray Reducer)
    const _addTrayReducer = (pJoin, pLarge, wSmallM, dirToSmall) => {
      const lenM = pJoin.distanceTo(pLarge);
      if (lenM < 0.02) return;
      const hwL = wM / 2, hwS = wSmallM / 2;
      const rg = new THREE.Group();
      rg.position.copy(pLarge).lerp(pJoin, 0.5);
      _orientGroup3D(rg, dirToSmall, new THREE.Vector3(0, 0, 1));

      const dw = hwL - hwS;
      const slantLen = Math.hypot(lenM, dw);
      const ang = Math.atan2(dw, lenM);
      [-1, 1].forEach(side => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(wallT, hM, slantLen), railMat);
        rail.position.set(side * (hwL + hwS) / 2, 0, 0);
        rail.rotation.y = -side * ang;
        rail.castShadow = true;
        rg.add(rail);
      });
      // 梯形底板
      const botGeo = new THREE.BufferGeometry();
      const yB = -hM / 2 + wallT / 2;
      const verts = new Float32Array([
        -hwL, yB, -lenM / 2,  hwL, yB, -lenM / 2,  hwS, yB, lenM / 2,
        -hwL, yB, -lenM / 2,  hwS, yB, lenM / 2,  -hwS, yB, lenM / 2,
      ]);
      botGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      botGeo.computeVertexNormals();
      const botMat = baseMat.clone();
      botMat.side = THREE.DoubleSide;
      rg.add(new THREE.Mesh(botGeo, botMat));

      const cLarge = new THREE.Mesh(new THREE.BoxGeometry(wM + 0.02, hM + 0.01, 0.035), fittingMat);
      cLarge.position.set(0, 0, -lenM / 2);
      const cSmall = new THREE.Mesh(new THREE.BoxGeometry(wSmallM + 0.02, hM + 0.01, 0.035), fittingMat);
      cSmall.position.set(0, 0, lenM / 2);
      rg.add(cLarge, cSmall);
      trayGroup.add(rg);
    };
    if (trayRed?.start && nPts >= 2) {
      const lenM = trayRed.start.lenMm / 1000;
      const d = new THREE.Vector3().subVectors(pts3[0], pts3[1]);
      if (d.length() > lenM + 0.02) {
        d.normalize();
        const pL = pts3[0].clone().addScaledVector(d, -lenM);
        // 重新以 pL 裁切首段顯示長度（在上面已畫過直線段，為避免重疊於上面處理較佳，改在建直線段前設定 trimStart/trimEnd）
        _addTrayReducer(pts3[0], pL, Math.max(0.08, trayRed.start.sizeSmall / 1000), d);
      }
    }
    if (trayRed?.end && nPts >= 2) {
      const lenM = trayRed.end.lenMm / 1000;
      const d = new THREE.Vector3().subVectors(pts3[nPts - 1], pts3[nPts - 2]);
      if (d.length() > lenM + 0.02) {
        d.normalize();
        const pL = pts3[nPts - 1].clone().addScaledVector(d, -lenM);
        _addTrayReducer(pts3[nPts - 1], pL, Math.max(0.08, trayRed.end.sizeSmall / 1000), d);
      }
    }

    _scene3.add(trayGroup);
    _meshes.push(trayGroup);
    _pipes3.push(trayGroup);
  }

  // ── 電力 Busway 匯流排／母線槽 3D 實體（金屬外殼＋色條＋轉彎接頭） ──
  function _addBusway3D(obj, floorOffsetM, H_room) {
    if (!obj.points || obj.points.length < 2) return;

    const BUS_COLORS = { feed_a: 0xeab308, feed_b: 0x3b82f6, power: 0xf97316 };
    const stripeColor = BUS_COLORS[obj.busSystem] || 0xeab308;
    const wM = Math.max(0.1, (obj.widthMm || 200) / 1000);
    const hM = Math.max(0.08, (obj.h || 150) / 1000);
    const defBusM = (typeof assume === 'function' ? assume('buswayElevMm') : 2800) / 1000;
    const elevM = (obj.elevation != null && isFinite(obj.elevation)) ? (obj.elevation / 1000) : defBusM;
    const yM = floorOffsetM + elevM + hM / 2;

    const busGroup = new THREE.Group();
    busGroup.userData = { layer: 'ceiling', originY: yM, objId: obj.id, isPipe: true };

    const bodyMat   = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.78 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: stripeColor, roughness: 0.3, metalness: 0.4, emissive: stripeColor, emissiveIntensity: 0.15 });
    const jointMat  = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.85 });

    const pts3 = _expandMepPts3(obj, floorOffsetM, yM, hM / 2);
    const nPts = pts3.length;
    const trimStart = new Array(nPts - 1).fill(0);
    const trimEnd   = new Array(nPts - 1).fill(0);

    // 1. 轉彎節點生成直角轉彎接頭箱（含水平與垂直升降轉角）
    for (let i = 1; i < nPts - 1; i++) {
      const pPrev = pts3[i - 1], pCurr = pts3[i], pNext = pts3[i + 1];
      const vIn  = new THREE.Vector3().subVectors(pCurr, pPrev);
      const vOut = new THREE.Vector3().subVectors(pNext, pCurr);
      const lIn = vIn.length(), lOut = vOut.length();
      if (lIn < 0.05 || lOut < 0.05) continue;
      vIn.normalize(); vOut.normalize();
      if (vIn.dot(vOut) > 0.98) continue;

      const trim = Math.min(Math.min(lIn, lOut) * 0.42, wM * 0.6);
      trimEnd[i - 1] = trim;
      trimStart[i] = trim;

      const hint = _horizHintForSeg(pts3, i);
      const elbowGroup = new THREE.Group();
      elbowGroup.position.copy(pCurr);
      _orientGroup3D(elbowGroup, Math.abs(vIn.y) < 0.9 ? vIn : vOut, hint);
      const elbowBox = new THREE.Mesh(new THREE.BoxGeometry(wM + 0.03, hM + 0.02, wM + 0.03), bodyMat);
      elbowBox.castShadow = true; elbowBox.receiveShadow = true;
      const elbowCap = new THREE.Mesh(new THREE.BoxGeometry(wM * 0.55, 0.016, wM * 0.55), stripeMat);
      elbowCap.position.set(0, hM / 2 + 0.006, 0);
      elbowGroup.add(elbowBox, elbowCap);
      busGroup.add(elbowGroup);

      [{ pos: pCurr.clone().addScaledVector(vIn, -trim), dir: vIn }, { pos: pCurr.clone().addScaledVector(vOut, trim), dir: vOut }].forEach(end => {
        const coupler = new THREE.Mesh(new THREE.BoxGeometry(wM + 0.04, hM + 0.03, 0.05), jointMat);
        coupler.position.copy(end.pos);
        _orientGroup3D(coupler, end.dir, hint);
        busGroup.add(coupler);
      });
    }

    // 2. 直線母線槽段（支援水平與垂直立管段）
    for (let i = 0; i < nPts - 1; i++) {
      const p1 = pts3[i], p2 = pts3[i + 1];
      const dir = new THREE.Vector3().subVectors(p2, p1);
      if (dir.length() < 0.01) continue;
      dir.normalize();
      const sPt = p1.clone().addScaledVector(dir, trimStart[i]);
      const ePt = p2.clone().addScaledVector(dir, -trimEnd[i]);
      const len = sPt.distanceTo(ePt);
      if (len < 0.01) continue;

      const segGroup = new THREE.Group();
      segGroup.position.copy(sPt).lerp(ePt, 0.5);
      _orientGroup3D(segGroup, dir, _horizHintForSeg(pts3, i));

      const housing = new THREE.Mesh(new THREE.BoxGeometry(wM, hM, len), bodyMat);
      housing.castShadow = true; housing.receiveShadow = true;
      const topStripe = new THREE.Mesh(new THREE.BoxGeometry(wM * 0.45, 0.014, len), stripeMat);
      topStripe.position.y = hM / 2 + 0.005;
      segGroup.add(housing, topStripe);

      // 每 3m 一個母線接頭盒 (Joint Pack)
      const jointStep = 3.0;
      const jCount = Math.floor(len / jointStep);
      for (let k = 1; k < jCount; k++) {
        const jz = -len / 2 + (k / jCount) * len;
        const jp = new THREE.Mesh(new THREE.BoxGeometry(wM + 0.025, hM + 0.025, 0.06), jointMat);
        jp.position.z = jz;
        segGroup.add(jp);
      }
      busGroup.add(segGroup);
    }

    _scene3.add(busGroup);
    _meshes.push(busGroup);
    _pipes3.push(busGroup);
  }

  // ── 空調風管 Duct 3D 實體（矩形預設／可選圓形 + 法蘭接頭 + 異徑大小頭） ──
  function _addDuct3D(obj, floorOffsetM, H_room) {
    if (!obj.points || obj.points.length < 2) return;

    const DUCT_COLORS = { supply: 0x38bdf8, return: 0x818cf8, exhaust: 0xf472b6, fresh: 0x4ade80 };
    const sysColor = DUCT_COLORS[obj.ductSystem] || 0x38bdf8;
    const isRound = obj.shape === 'round';
    const wM = isRound ? Math.max(0.1, (obj.diamMm || 400) / 1000) : Math.max(0.15, (obj.widthMm || 800) / 1000);
    const hM = isRound ? wM : Math.max(0.15, (obj.h || 400) / 1000);
    const defDuctM = (typeof assume === 'function' ? assume('ductElevMm') : 2700) / 1000;
    const elevM = (obj.elevation != null && isFinite(obj.elevation)) ? (obj.elevation / 1000) : defDuctM;
    const yM = isRound ? (floorOffsetM + elevM) : (floorOffsetM + elevM + hM / 2);

    const ductGroup = new THREE.Group();
    ductGroup.userData = { layer: 'ceiling', originY: yM, objId: obj.id, isPipe: true };

    const metalMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.38, metalness: 0.72 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: sysColor, roughness: 0.35, metalness: 0.4, emissive: sysColor, emissiveIntensity: 0.12 });
    const flangeMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.8 });

    const pts3 = _expandMepPts3(obj, floorOffsetM, yM, isRound ? 0 : hM / 2);
    const nPts = pts3.length;
    const trimStart = new Array(nPts - 1).fill(0);
    const trimEnd = new Array(nPts - 1).fill(0);

    const ductRed = _mepReducerMap ? _mepReducerMap.get(String(obj.id)) : null;
    if (ductRed?.start && nPts >= 2) {
      const lenM = ductRed.start.lenMm / 1000;
      if (pts3[0].distanceTo(pts3[1]) > lenM + 0.02) trimStart[0] = Math.max(trimStart[0], lenM);
    }
    if (ductRed?.end && nPts >= 2) {
      const lenM = ductRed.end.lenMm / 1000;
      if (pts3[nPts - 1].distanceTo(pts3[nPts - 2]) > lenM + 0.02) trimEnd[nPts - 2] = Math.max(trimEnd[nPts - 2], lenM);
    }

    // 偵測分歧接點 (Branch Take-off)：端點落在同高程另一條風管中段且非共線順接 → 退縮至主管外緣並加領口法蘭
    const _findBranchOffset = (ptIdx, adjIdx) => {
      if (typeof App === 'undefined' || !App.getState || typeof distPointSeg !== 'function') return 0;
      const pt = pts3[ptIdx], adj = pts3[adjIdx];
      const bx = adj.x - pt.x, bz = adj.z - pt.z;
      const bLen = Math.hypot(bx, bz);
      if (bLen < 0.05) return 0;
      const allObjs = App.getState().objects || [];
      for (const m of allObjs) {
        if (m.type !== 'duct' || String(m.id) === String(obj.id) || !Array.isArray(m.points) || m.points.length < 2) continue;
        if (String(m.floor ?? 0) !== String(obj.floor ?? 0)) continue;
        const mElev = (m.elevation != null ? m.elevation : 2700) / 1000;
        const mHalfW = (m.shape === 'round' ? (m.diamMm || 400) : (m.widthMm || 800)) / 2000;
        if (Math.abs(mElev - elevM) > 0.3) continue;
        const p2d = { x: pt.x * 1000, y: pt.z * 1000 };
        // 若端點剛好接在主管的端點上（距離 <= 60mm），屬於接續/異徑大小頭而非 T 型分歧
        const mFirst = m.points[0], mLast = m.points[m.points.length - 1];
        if (Math.hypot(p2d.x - mFirst.x, p2d.y - mFirst.y) <= 60 || Math.hypot(p2d.x - mLast.x, p2d.y - mLast.y) <= 60) continue;
        for (let s = 0; s < m.points.length - 1; s++) {
          if (distPointSeg(p2d, m.points[s], m.points[s + 1]) <= mHalfW * 1000 + 60) {
            const mx = m.points[s + 1].x - m.points[s].x, my = m.points[s + 1].y - m.points[s].y;
            const mLen = Math.hypot(mx, my);
            if (mLen > 1 && Math.abs((bx / bLen) * (mx / mLen) + (bz / bLen) * (my / mLen)) > 0.85) continue; // 共線重疊不算 T 接
            return mHalfW;
          }
        }
      }
      return 0;
    };
    const _makeCollar = (pos, dirVec, hint) => {
      const collar = isRound
        ? new THREE.Mesh(new THREE.CylinderGeometry(wM / 2 + 0.02, wM / 2 + 0.02, 0.04, 18), flangeMat)
        : new THREE.Mesh(new THREE.BoxGeometry(wM + 0.04, hM + 0.04, 0.04), flangeMat);
      collar.position.copy(pos);
      if (isRound) collar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirVec);
      else _orientGroup3D(collar, dirVec, hint);
      ductGroup.add(collar);
    };
    if (!ductRed?.start && nPts >= 2) {
      const bOff = _findBranchOffset(0, 1);
      if (bOff > 0 && pts3[0].distanceTo(pts3[1]) > bOff + 0.05) {
        trimStart[0] = Math.max(trimStart[0], bOff);
        const dir0 = new THREE.Vector3().subVectors(pts3[1], pts3[0]).normalize();
        _makeCollar(pts3[0].clone().addScaledVector(dir0, bOff), dir0, _horizHintForSeg(pts3, 0));
      }
    }
    if (!ductRed?.end && nPts >= 2) {
      const bOff = _findBranchOffset(nPts - 1, nPts - 2);
      if (bOff > 0 && pts3[nPts - 1].distanceTo(pts3[nPts - 2]) > bOff + 0.05) {
        trimEnd[nPts - 2] = Math.max(trimEnd[nPts - 2], bOff);
        const dirLast = new THREE.Vector3().subVectors(pts3[nPts - 1], pts3[nPts - 2]).normalize();
        _makeCollar(pts3[nPts - 1].clone().addScaledVector(dirLast, -bOff), dirLast, _horizHintForSeg(pts3, nPts - 2));
      }
    }

    if (isRound) {
      const radiusM = wM / 2;
      for (let i = 1; i < nPts - 1; i++) {
        const pPrev = pts3[i - 1], pCurr = pts3[i], pNext = pts3[i + 1];
        const vIn = new THREE.Vector3().subVectors(pCurr, pPrev);
        const vOut = new THREE.Vector3().subVectors(pNext, pCurr);
        const lIn = vIn.length(), lOut = vOut.length();
        if (lIn < 0.05 || lOut < 0.05) continue;
        vIn.normalize(); vOut.normalize();
        if (vIn.dot(vOut) > 0.98) continue;
        const trim = Math.min(Math.min(lIn, lOut) * 0.42, Math.max(radiusM * 2.0, 0.12));
        trimEnd[i - 1] = Math.max(trimEnd[i - 1], trim);
        trimStart[i] = Math.max(trimStart[i], trim);
        const pIn = pCurr.clone().addScaledVector(vIn, -trim);
        const pOut = pCurr.clone().addScaledVector(vOut, trim);
        const curve = new THREE.QuadraticBezierCurve3(pIn, pCurr, pOut);
        const elbow = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, radiusM * 1.02, 16, false), metalMat);
        elbow.castShadow = true; elbow.receiveShadow = true;
        ductGroup.add(elbow);
      }
      for (let i = 0; i < nPts - 1; i++) {
        const p1 = pts3[i], p2 = pts3[i + 1];
        const dir = new THREE.Vector3().subVectors(p2, p1);
        const fullLen = dir.length();
        if (fullLen < 0.01 || trimStart[i] + trimEnd[i] >= fullLen - 0.01) continue;
        dir.normalize();
        const sPt = p1.clone().addScaledVector(dir, trimStart[i]);
        const ePt = p2.clone().addScaledVector(dir, -trimEnd[i]);
        const len = sPt.distanceTo(ePt);
        if (len < 0.01) continue;
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radiusM, radiusM, len, 18), metalMat);
        cyl.position.copy(sPt).lerp(ePt, 0.5);
        cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        cyl.castShadow = true; cyl.receiveShadow = true;
        ductGroup.add(cyl);
      }
      const _addRoundDuctReducer = (pJoin, pLarge, rSmall, dyM, dirToSmall) => {
        const lenM = pJoin.distanceTo(pLarge);
        if (lenM < 0.02) return;
        const rg = new THREE.Group();
        rg.position.copy(pLarge).lerp(pJoin, 0.5);
        _orientGroup3D(rg, dirToSmall, new THREE.Vector3(0, 0, 1));
        const segs = 20, z0 = -lenM / 2, z1 = lenM / 2;
        const verts = [];
        for (let k = 0; k < segs; k++) {
          const a0 = (k / segs) * Math.PI * 2;
          const a1 = ((k + 1) / segs) * Math.PI * 2;
          const xL0 = Math.cos(a0) * radiusM, yL0 = Math.sin(a0) * radiusM;
          const xL1 = Math.cos(a1) * radiusM, yL1 = Math.sin(a1) * radiusM;
          const xS0 = Math.cos(a0) * rSmall,  yS0 = Math.sin(a0) * rSmall + dyM;
          const xS1 = Math.cos(a1) * rSmall,  yS1 = Math.sin(a1) * rSmall + dyM;
          verts.push(xL0, yL0, z0,  xL1, yL1, z0,  xS1, yS1, z1);
          verts.push(xL0, yL0, z0,  xS1, yS1, z1,  xS0, yS0, z1);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        geo.computeVertexNormals();
        const rMat = metalMat.clone(); rMat.side = THREE.DoubleSide;
        const cone = new THREE.Mesh(geo, rMat);
        cone.castShadow = true; cone.receiveShadow = true;
        rg.add(cone);
        const fL = new THREE.Mesh(new THREE.CylinderGeometry(radiusM + 0.015, radiusM + 0.015, 0.025, 18), flangeMat);
        fL.rotation.x = Math.PI / 2; fL.position.set(0, 0, z0);
        const fS = new THREE.Mesh(new THREE.CylinderGeometry(rSmall + 0.015, rSmall + 0.015, 0.025, 18), flangeMat);
        fS.rotation.x = Math.PI / 2; fS.position.set(0, dyM, z1);
        rg.add(fL, fS);
        ductGroup.add(rg);
      };
      if (ductRed?.start && nPts >= 2) {
        const lenM = ductRed.start.lenMm / 1000;
        const d = new THREE.Vector3().subVectors(pts3[0], pts3[1]);
        if (d.length() > lenM + 0.02) {
          d.normalize();
          const rS = ductRed.start.sizeSmall / 2000;
          const dyM = (ductRed.start.elevSmall - ductRed.start.elevLarge) / 1000;
          _addRoundDuctReducer(pts3[0], pts3[0].clone().addScaledVector(d, -lenM), rS, dyM, d);
        }
      }
      if (ductRed?.end && nPts >= 2) {
        const lenM = ductRed.end.lenMm / 1000;
        const d = new THREE.Vector3().subVectors(pts3[nPts - 1], pts3[nPts - 2]);
        if (d.length() > lenM + 0.02) {
          d.normalize();
          const rS = ductRed.end.sizeSmall / 2000;
          const dyM = (ductRed.end.elevSmall - ductRed.end.elevLarge) / 1000;
          _addRoundDuctReducer(pts3[nPts - 1], pts3[nPts - 1].clone().addScaledVector(d, -lenM), rS, dyM, d);
        }
      }
    } else {
      for (let i = 1; i < nPts - 1; i++) {
        const pPrev = pts3[i - 1], pCurr = pts3[i], pNext = pts3[i + 1];
        const vIn = new THREE.Vector3().subVectors(pCurr, pPrev);
        const vOut = new THREE.Vector3().subVectors(pNext, pCurr);
        const lIn = vIn.length(), lOut = vOut.length();
        if (lIn < 0.05 || lOut < 0.05) continue;
        vIn.normalize(); vOut.normalize();
        if (vIn.dot(vOut) > 0.98) continue;
        const trim = Math.min(Math.min(lIn, lOut) * 0.42, Math.max(wM, hM) * 0.85);
        trimEnd[i - 1] = Math.max(trimEnd[i - 1], trim);
        trimStart[i] = Math.max(trimStart[i], trim);
        const pIn = pCurr.clone().addScaledVector(vIn, -trim);
        const pOut = pCurr.clone().addScaledVector(vOut, trim);
        const hint = _horizHintForSeg(pts3, i);
        const isVertTurn = Math.abs(vIn.y) > 0.5 || Math.abs(vOut.y) > 0.5;
        const turnHoriz = Math.hypot(vIn.x, vIn.z) > 0.1
          ? new THREE.Vector3(vIn.x, 0, vIn.z).normalize()
          : (Math.hypot(vOut.x, vOut.z) > 0.1 ? new THREE.Vector3(vOut.x, 0, vOut.z).normalize() : hint.clone().setY(0).normalize());
        const fixedRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), turnHoriz).normalize();

        // 平滑掃掠矩形彎頭（無鋸齒階梯）
        const curve = new THREE.QuadraticBezierCurve3(pIn, pCurr, pOut);
        const { geo, stripeGeo } = _buildSweptRectTubeGeo(curve, 10, wM, hM, isVertTurn ? fixedRight : null);
        const mBody = metalMat.clone(); mBody.side = THREE.DoubleSide;
        const mStripe = stripeMat.clone(); mStripe.side = THREE.DoubleSide;
        const bodyMesh = new THREE.Mesh(geo, mBody);
        bodyMesh.castShadow = true; bodyMesh.receiveShadow = true;
        ductGroup.add(bodyMesh, new THREE.Mesh(stripeGeo, mStripe));
        [ { pos: pIn, dir: vIn }, { pos: pOut, dir: vOut } ].forEach(end => {
          const fl = new THREE.Mesh(new THREE.BoxGeometry(wM + 0.03, hM + 0.03, 0.03), flangeMat);
          fl.position.copy(end.pos);
          _orientGroup3D(fl, end.dir, hint);
          ductGroup.add(fl);
        });
      }
      _drawBoxEndJunction(obj, pts3, trimStart, trimEnd, wM, hM, elevM, ductGroup, null, { metalMat, stripeMat });
      for (let i = 0; i < nPts - 1; i++) {
        const p1 = pts3[i], p2 = pts3[i + 1];
        const dir = new THREE.Vector3().subVectors(p2, p1);
        const fullLen = dir.length();
        if (fullLen < 0.01 || trimStart[i] + trimEnd[i] >= fullLen - 0.01) continue;
        dir.normalize();
        const sPt = p1.clone().addScaledVector(dir, trimStart[i]);
        const ePt = p2.clone().addScaledVector(dir, -trimEnd[i]);
        const len = sPt.distanceTo(ePt);
        if (len < 0.01) continue;
        const sg = new THREE.Group();
        sg.position.copy(sPt).lerp(ePt, 0.5);
        _orientGroup3D(sg, dir, _horizHintForSeg(pts3, i));
        const body = new THREE.Mesh(new THREE.BoxGeometry(wM, hM, len), metalMat);
        body.castShadow = true; body.receiveShadow = true;
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(wM * 0.35, 0.012, len), stripeMat);
        stripe.position.y = hM / 2 + 0.006;
        sg.add(body, stripe);
        const fCount = Math.floor(len / 1.5);
        for (let k = 1; k < fCount; k++) {
          const fz = -len / 2 + (k / fCount) * len;
          const fl = new THREE.Mesh(new THREE.BoxGeometry(wM + 0.03, hM + 0.03, 0.03), flangeMat);
          fl.position.z = fz;
          sg.add(fl);
        }
        ductGroup.add(sg);
      }
      const _addRectDuctReducer = (pJoin, pLarge, wSmallM, hSmallM, dyM, dirToSmall) => {
        const lenM = pJoin.distanceTo(pLarge);
        if (lenM < 0.02) return;
        const hwL = wM / 2, hwS = wSmallM / 2, hhL = hM / 2, hhS = hSmallM / 2;
        const rg = new THREE.Group();
        rg.position.copy(pLarge).lerp(pJoin, 0.5);
        _orientGroup3D(rg, dirToSmall, new THREE.Vector3(0, 0, 1));
        const z0 = -lenM / 2, z1 = lenM / 2;
        const yB = -hhS + dyM, yT = hhS + dyM;
        const pos = new Float32Array([
          // 底面
          -hwL,-hhL,z0,  hwL,-hhL,z0,  hwS,yB,z1,  -hwL,-hhL,z0,  hwS,yB,z1, -hwS,yB,z1,
          // 頂面
          -hwL, hhL,z0,  hwS, yT,z1,  hwL, hhL,z0,  -hwL, hhL,z0, -hwS, yT,z1,  hwS, yT,z1,
          // 左側
          -hwL,-hhL,z0, -hwS,yB,z1, -hwS, yT,z1,  -hwL,-hhL,z0, -hwS, yT,z1, -hwL, hhL,z0,
          // 右側
           hwL,-hhL,z0,  hwS, yT,z1,  hwS,yB,z1,   hwL,-hhL,z0,  hwL, hhL,z0,  hwS, yT,z1,
        ]);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.computeVertexNormals();
        const rMat = metalMat.clone(); rMat.side = THREE.DoubleSide;
        rg.add(new THREE.Mesh(geo, rMat));
        const flL = new THREE.Mesh(new THREE.BoxGeometry(wM + 0.03, hM + 0.03, 0.03), flangeMat); flL.position.z = z0;
        const flS = new THREE.Mesh(new THREE.BoxGeometry(wSmallM + 0.03, hSmallM + 0.03, 0.03), flangeMat); flS.position.set(0, dyM, z1);
        rg.add(flL, flS);
        ductGroup.add(rg);
      };
      if (ductRed?.start && nPts >= 2) {
        const lenM = ductRed.start.lenMm / 1000;
        const d = new THREE.Vector3().subVectors(pts3[0], pts3[1]);
        if (d.length() > lenM + 0.02) {
          d.normalize();
          const hS = Math.max(0.1, (ductRed.start.hSmall || 400) / 1000);
          const dyM = (ductRed.start.elevSmall / 1000 + hS / 2) - (ductRed.start.elevLarge / 1000 + hM / 2);
          _addRectDuctReducer(pts3[0], pts3[0].clone().addScaledVector(d, -lenM), Math.max(0.1, ductRed.start.sizeSmall / 1000), hS, dyM, d);
        }
      }
      if (ductRed?.end && nPts >= 2) {
        const lenM = ductRed.end.lenMm / 1000;
        const d = new THREE.Vector3().subVectors(pts3[nPts - 1], pts3[nPts - 2]);
        if (d.length() > lenM + 0.02) {
          d.normalize();
          const hS = Math.max(0.1, (ductRed.end.hSmall || 400) / 1000);
          const dyM = (ductRed.end.elevSmall / 1000 + hS / 2) - (ductRed.end.elevLarge / 1000 + hM / 2);
          _addRectDuctReducer(pts3[nPts - 1], pts3[nPts - 1].clone().addScaledVector(d, -lenM), Math.max(0.1, ductRed.end.sizeSmall / 1000), hS, dyM, d);
        }
      }
    }

    _scene3.add(ductGroup);
    _meshes.push(ductGroup);
    _pipes3.push(ductGroup);
  }

  // ── Busway 插接箱 (Tap-off Box) 3D 實體 ──
  function _addBuswayTap3D(obj, xM, zM, wM, dM, hM, yM, rotDeg) {
    const BUS_COLORS = { feed_a: 0xeab308, feed_b: 0x3b82f6, power: 0xf97316 };
    const sysColor = BUS_COLORS[obj.busSystem] || 0xf59e0b;

    const grp = new THREE.Group();
    grp.position.set(xM, yM, zM);
    grp.rotation.y = -(rotDeg || 0) * Math.PI / 180;
    grp.userData = { layer: 'ceiling', originY: yM, objId: obj.id, isPipe: true };

    const boxMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.75 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(wM, hM, dM), boxMat);
    body.castShadow = true; body.receiveShadow = true;
    grp.add(body);

    // 頂部夾緊母線槽的插接頸部 (Plug-in Collar)
    const collar = new THREE.Mesh(
      new THREE.BoxGeometry(wM * 0.65, 0.08, dM * 0.65),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.8 })
    );
    collar.position.y = hM / 2 + 0.04;
    grp.add(collar);

    // 前面迴路色條與斷路器旋鈕
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(wM * 0.85, 0.03, 0.015),
      new THREE.MeshStandardMaterial({ color: sysColor, emissive: sysColor, emissiveIntensity: 0.2 })
    );
    stripe.position.set(0, hM * 0.28, -dM / 2 - 0.006);
    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.09, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 })
    );
    handle.position.set(0, -hM * 0.05, -dM / 2 - 0.02);
    grp.add(stripe, handle);

    _scene3.add(grp);
    _meshes.push(grp);
    _pipes3.push(grp);
  }



  // ── 標籤 3D 浮動銘牌 (Crisp High-DPI Billboard Badges) ──
  function _addLabel3D(obj, x, y, z, layerName) {
    const meta = TYPE_BADGE[obj.type] || { badge: obj.type, color: '#38bdf8', isKey: true };
    const labelText = obj.label ? `[${meta.badge}] ${obj.label}` : `[${meta.badge}]`;

    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 64;
    const ctx = canvas.getContext('2d');
    
    // 背景深色圓角銘牌
    ctx.fillStyle = 'rgba(8, 14, 26, 0.88)';
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 3;
    
    const rx = 4, ry = 4, rw = 248, rh = 56, rad = 10;
    ctx.beginPath();
    ctx.moveTo(rx + rad, ry);
    ctx.lineTo(rx + rw - rad, ry);
    ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + rad);
    ctx.lineTo(rx + rw, ry + rh - rad);
    ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - rad, ry + rh);
    ctx.lineTo(rx + rad, ry + rh);
    ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - rad);
    ctx.lineTo(rx, ry + rad);
    ctx.quadraticCurveTo(rx, ry, rx + rad, ry);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 類別鮮豔色彩立體邊條
    ctx.fillStyle = meta.color;
    ctx.fillRect(8, 12, 6, 40);

    // 文字
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 22px "Noto Sans TC", "Microsoft JhengHei", "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, 24, 32);

    // 鎖定物件：右側畫鎖頭圖形（不用 emoji）
    if (typeof isObjectLocked === 'function' && isObjectLocked(obj)) {
      ctx.strokeStyle = '#E0B97F';
      ctx.fillStyle = '#E0B97F';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(232, 26, 7, Math.PI, 0);
      ctx.stroke();
      ctx.fillRect(222, 26, 20, 16);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.set(1.2, 0.3, 1);
    sprite.center.set(0.5, 0); // 錨點在底部中心，端正浮在設備頂部上方
    const hM = (obj.h || (typeof OBJ_HEIGHT !== 'undefined' && OBJ_HEIGHT[obj.type]) || (typeof getObjDef === 'function' && getObjDef(obj.type)?.defaultH) || 2000) / 1000;
    const anchorY = Math.max(0, y - 0.22 - hM / 2);
    sprite.userData = { layer: layerName, originY: y, isKey: meta.isKey, objId: obj.id, anchor: new THREE.Vector3(x, anchorY, z) };

    // 依當前 _labelMode 設定初始可見度
    if (_labelMode === 'none') {
      sprite.visible = false;
    } else if (_labelMode === 'key') {
      sprite.visible = meta.isKey;
    } else {
      sprite.visible = true;
    }
    
    _scene3.add(sprite);
    _labels3d.push(sprite);
    // 不加入 _meshes，避免干擾滑鼠點擊開門與設備選取
  }

  function _applyLabelMode() {
    const sbOn = typeof SectionBox3D !== 'undefined' && SectionBox3D.isEnabled();
    _labels3d.forEach(s => {
      let vis = true;
      if (_labelMode === 'none') vis = false;
      else if (_labelMode === 'key') vis = !!s.userData.isKey;
      if (vis && sbOn && !SectionBox3D.contains(s.userData.anchor || s.position)) vis = false;
      s.visible = vis;
    });
  }

  function cycleLabelMode() {
    if (_labelMode === 'all') {
      _labelMode = 'key';
    } else if (_labelMode === 'key') {
      _labelMode = 'none';
    } else {
      _labelMode = 'all';
    }
    _applyLabelMode();
    _updateLabelButtonUi();
  }

  function _updateLabelButtonUi() {
    const el = document.getElementById('label_mode_text');
    if (el) {
      if (_labelMode === 'all') el.textContent = '標籤：全部顯示';
      else if (_labelMode === 'key') el.textContent = '標籤：主要機組';
      else el.textContent = '標籤：已隱藏';
    }
  }

  // ── 3D 量測輔助函式與事件處理（Revit 風格：表面/上/中/下參考點 + 對地淨高） ──
  function _ensureMeasureGroup() {
    if (!_scene3) return null;
    if (!_measure3DGroup) {
      _measure3DGroup = new THREE.Group();
      _measure3DGroup.name = '__measure3d_group';
      _measure3DGroup.userData.noClip = true;
      _scene3.add(_measure3DGroup);
    } else if (_measure3DGroup.parent !== _scene3) {
      _scene3.add(_measure3DGroup);
    }
    return _measure3DGroup;
  }

  function _makeMeasureSprite(text, bgColor = 'rgba(15, 23, 42, 0.92)', borderColor = '#38bdf8') {
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    const font = 'bold 26px "JetBrains Mono", Consolas, monospace';
    ctx.font = font;
    const tw = Math.ceil(ctx.measureText(text).width);
    c.width = tw + 36;
    c.height = 52;
    ctx.font = font;
    ctx.fillStyle = bgColor;
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(2, 2, c.width - 4, c.height - 4, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, c.width / 2, c.height / 2 + 1);

    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true });
    const sp = new THREE.Sprite(mat);
    const scaleH = 0.28;
    sp.scale.set(scaleH * (c.width / c.height), scaleH, 1);
    sp.renderOrder = 999;
    return sp;
  }

  function _formatMeasureLabel(p1, p2, customPrefix = '') {
    const dist = p1.distanceTo(p2);
    const horiz = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    const dy = Math.abs(p2.y - p1.y);
    if (customPrefix) return `${customPrefix} ${dy.toFixed(2)} m`;
    return `${dist.toFixed(2)} m (水平 ${horiz.toFixed(2)} · ΔH ${dy.toFixed(2)})`;
  }

  function _createMeasureVisual(p1, p2, isPreview = false, customPrefix = '') {
    const g = new THREE.Group();
    const color = isPreview ? 0xfbbf24 : (customPrefix ? 0x34d399 : 0x38bdf8);
    const dotGeo = new THREE.SphereGeometry(0.055, 12, 12);
    const dotMat = new THREE.MeshBasicMaterial({ color, depthTest: false });
    const d1 = new THREE.Mesh(dotGeo, dotMat); d1.position.copy(p1); d1.renderOrder = 998;
    const d2 = new THREE.Mesh(dotGeo, dotMat); d2.position.copy(p2); d2.renderOrder = 998;
    g.add(d1, d2);

    const lineGeo = new THREE.BufferGeometry().setFromPoints([p1, p2]);
    const lineMat = new THREE.LineBasicMaterial({ color, depthTest: false });
    const line = new THREE.Line(lineGeo, lineMat);
    line.renderOrder = 998;
    g.add(line);

    // Revit 式直角參考投影線（水平＋垂直ΔH輔助虛線）
    const dy = Math.abs(p2.y - p1.y);
    const horiz = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    if (!customPrefix && dy > 0.03 && horiz > 0.03) {
      const corner = new THREE.Vector3(p2.x, p1.y, p2.z);
      const auxGeo = new THREE.BufferGeometry().setFromPoints([p1, corner, p2]);
      const auxMat = new THREE.LineDashedMaterial({ color: 0x94a3b8, dashSize: 0.25, gapSize: 0.15, depthTest: false });
      const auxLine = new THREE.Line(auxGeo, auxMat);
      auxLine.computeLineDistances();
      auxLine.renderOrder = 997;
      g.add(auxLine);
    }

    const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
    mid.y += 0.22;
    const border = isPreview ? '#fbbf24' : (customPrefix ? '#34d399' : '#38bdf8');
    const sp = _makeMeasureSprite(_formatMeasureLabel(p1, p2, customPrefix), 'rgba(15, 23, 42, 0.92)', border);
    if (_camera) {
      const camDist = _camera.position.distanceTo(mid);
      const sH = Math.max(0.22, Math.min(1.1, camDist * 0.032));
      sp.scale.set(sH * (sp.scale.x / sp.scale.y), sH, 1);
    }
    sp.position.copy(mid);
    g.add(sp);
    return g;
  }

  function _getHitObjectYRange(hit) {
    const obj = hit.object;
    if (obj.isInstancedMesh && hit.instanceId != null) {
      obj.geometry.computeBoundingBox();
      const b = obj.geometry.boundingBox.clone();
      const m = new THREE.Matrix4();
      obj.getMatrixAt(hit.instanceId, m);
      b.applyMatrix4(m);
      b.applyMatrix4(obj.matrixWorld);
      return { minY: b.min.y, maxY: b.max.y, centerY: (b.min.y + b.max.y) / 2 };
    }
    // 對於多段管線/Busway/Tray，取單段 segGroup 或該 Mesh 自身 Box3
    let target = obj;
    if (obj.parent && obj.parent.isGroup && obj.parent !== _scene3 && !obj.parent.userData?.objId) {
      target = obj.parent;
    }
    const box = new THREE.Box3().setFromObject(target);
    return { minY: box.min.y, maxY: box.max.y, centerY: (box.min.y + box.max.y) / 2, box };
  }

  function _findHighlightRoot(hitObj) {
    let cur = hitObj;
    while (cur && cur.parent && cur.parent !== _scene3 && !cur.userData?.objId) {
      cur = cur.parent;
    }
    return cur || hitObj;
  }

  function _clearHighlightSlot(slot) {
    const rec = _measureHL[slot];
    if (!rec) return;
    if (rec.overlay && _scene3) {
      _scene3.remove(rec.overlay);
      _clearSceneRecursively(rec.overlay);
    }
    if (rec.swapped) {
      rec.swapped.forEach(({ mesh, origMat, tempMat }) => {
        mesh.material = origMat;
        if (tempMat && tempMat.dispose) tempMat.dispose();
      });
    }
    _measureHL[slot] = null;
  }

  function _highlightHitTarget(hit, colorHex, slot) {
    if (!hit || !hit.object || !_scene3) { _clearHighlightSlot(slot); return; }
    const obj = hit.object;

    // InstancedMesh：直接套用該實例的完整旋轉／縮放／位移矩陣，不影響其他實例也不遮蓋鄰近設備
    if (obj.isInstancedMesh && hit.instanceId != null) {
      const key = `inst:${obj.uuid}:${hit.instanceId}`;
      if (_measureHL[slot]?.key === key) return;
      _clearHighlightSlot(slot);
      const m = new THREE.Matrix4();
      obj.getMatrixAt(hit.instanceId, m);
      const worldMat = obj.matrixWorld.clone().multiply(m);
      const overlay = new THREE.Mesh(
        new THREE.BoxGeometry(1.03, 1.03, 1.03),
        new THREE.MeshBasicMaterial({
          color: colorHex, transparent: true, opacity: 0.42,
          depthTest: true, depthWrite: false,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
        })
      );
      overlay.applyMatrix4(worldMat);
      overlay.renderOrder = 995;
      _scene3.add(overlay);
      _measureHL[slot] = { key, overlay };
      return;
    }

    const root = _findHighlightRoot(obj);
    // 地板／基地墊面不做整片變色，僅一般設備／牆體／管線變色
    if (!root || (!root.userData?.objId && !root.userData?.isRoomWall)) {
      _clearHighlightSlot(slot);
      return;
    }
    if (slot === 'hover' && _measureHL.pick1?.root === root) {
      _clearHighlightSlot('hover');
      return;
    }
    const key = `obj:${root.uuid}`;
    if (_measureHL[slot]?.key === key) return;
    _clearHighlightSlot(slot);

    const swapped = [];
    root.traverse(ch => {
      if (!ch.isMesh || !ch.material || ch.isLine) return;
      const origMat = ch.material;
      const tempMat = origMat.clone();
      if (tempMat.emissive) {
        tempMat.emissive.setHex(colorHex);
        tempMat.emissiveIntensity = 0.55;
      } else if (tempMat.color) {
        tempMat.color.setHex(colorHex);
      }
      ch.material = tempMat;
      swapped.push({ mesh: ch, origMat, tempMat });
    });
    _measureHL[slot] = { key, root, swapped };
  }

  function _raycastMeasureRef(e, p1Ref = null) {
    if (!_renderer || !_camera || !_scene3) return null;
    const rect = _renderer.domElement.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouse, _camera);
    const targets = _scene3.children.filter(ch =>
      ch !== _measure3DGroup && ch !== _measure3DPreview && ch !== _measureSnapMarker &&
      ch !== _hoverBoxHelper && ch !== _measureHL.hover?.overlay && ch !== _measureHL.pick1?.overlay &&
      !ch.isSprite && !(ch.userData && ch.userData.noClip)
    );
    const hasSB = typeof SectionBox3D !== 'undefined';
    const hits = raycaster.intersectObjects(targets, true).filter(h =>
      h.object && h.object.visible && !h.object.isSprite && !h.object.isLine &&
      (!hasSB || SectionBox3D.contains(h.point))
    );
    if (hits.length === 0) return null;

    // 若第一個擊中的是半透明外罩（如熱通道 containment），優先穿過它取內部實體設備，避免量測跳動
    const solidHit = hits.find(h => !(h.object.material && h.object.material.transparent && h.object.material.opacity < 0.45));
    const hit = solidHit || hits[0];
    const pt = hit.point.clone();
    const range = _getHitObjectYRange(hit);
    if (_measureRefMode !== 'surface' && isFinite(range.minY) && isFinite(range.maxY)) {
      if (_measureRefMode === 'top') pt.y = range.maxY;
      else if (_measureRefMode === 'center') pt.y = range.centerY;
      else if (_measureRefMode === 'bottom') pt.y = range.minY;
    }

    // 計算擊中面在世界座標中的單位法向量（InstancedMesh 需乘上該實例的旋轉縮放矩陣）
    let normal = new THREE.Vector3(0, 1, 0);
    if (hit.face && hit.face.normal) {
      normal = hit.face.normal.clone();
      let worldMat = hit.object.matrixWorld;
      if (hit.object.isInstancedMesh && hit.instanceId != null) {
        const instM = new THREE.Matrix4();
        hit.object.getMatrixAt(hit.instanceId, instM);
        worldMat = hit.object.matrixWorld.clone().multiply(instM);
      }
      const normMat = new THREE.Matrix3().getNormalMatrix(worldMat);
      normal.applyMatrix3(normMat).normalize();
    }

    if (p1Ref && e.shiftKey) {
      const horiz = Math.hypot(pt.x - p1Ref.point.x, pt.z - p1Ref.point.z);
      const dy = Math.abs(pt.y - p1Ref.point.y);
      if (dy > horiz) { pt.x = p1Ref.point.x; pt.z = p1Ref.point.z; }
      else { pt.y = p1Ref.point.y; }
    }
    return { point: pt, normal, hit, box: range.box };
  }

  // 兩面量測核心：若兩面法向量平行，將第 2 點垂直投影到第 1 面上取得真正的「面到面垂距」
  function _computeFaceToFaceEndpoints(ref1, ref2, useOrthoShift = false) {
    const p1 = ref1.point.clone();
    const p2 = ref2.point.clone();
    if (!useOrthoShift && ref1.normal && ref2.normal && _measureRefMode === 'surface') {
      const dot = Math.abs(ref1.normal.dot(ref2.normal));
      if (dot > 0.85) {
        const signedDist = p2.clone().sub(p1).dot(ref1.normal);
        // 僅當兩平行面真正存在法向間距（>= 2cm）時才做面到面垂直投影；同一平面（如地板上兩點）維持直線量測
        if (Math.abs(signedDist) >= 0.02) {
          const p1Proj = p2.clone().addScaledVector(ref1.normal, -signedDist);
          return { a: p1Proj, b: p2, isPerp: true };
        }
      }
    }
    return { a: p1, b: p2, isPerp: false };
  }

  function _getFloorElevationBelow(yVal) {
    const offsets = Object.values(_floorYOffset || {}).filter(v => isFinite(v)).sort((a, b) => b - a);
    for (const fy of offsets) {
      if (fy <= yVal + 0.05) return fy;
    }
    return 0;
  }

  function _updateSnapMarker(ref) {
    if (!ref || !ref.point || !_scene3) {
      if (_measureSnapMarker) _measureSnapMarker.visible = false;
      return;
    }
    if (!_measureSnapMarker) {
      _measureSnapMarker = new THREE.Group();
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.06, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0x4ade80, depthTest: false })
      );
      dot.renderOrder = 1000;
      const facePlane = new THREE.Mesh(
        new THREE.PlaneGeometry(0.45, 0.45),
        new THREE.MeshBasicMaterial({
          color: 0x22d3ee, transparent: true, opacity: 0.55,
          side: THREE.DoubleSide, depthTest: true, depthWrite: false,
          polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
        })
      );
      facePlane.renderOrder = 999;
      facePlane.name = 'facePlane';
      _measureSnapMarker.add(dot, facePlane);
      _scene3.add(_measureSnapMarker);
    } else if (_measureSnapMarker.parent !== _scene3) {
      _scene3.add(_measureSnapMarker);
    }
    _measureSnapMarker.position.copy(ref.point);
    const fp = _measureSnapMarker.getObjectByName('facePlane');
    if (fp && ref.normal) {
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), ref.normal);
      fp.quaternion.copy(q);
      fp.position.copy(ref.normal).multiplyScalar(0.012);
    }
    _measureSnapMarker.visible = true;
  }

  function _clearPreviewMeasure() {
    if (_measure3DPreview && _scene3) {
      _scene3.remove(_measure3DPreview);
      _clearSceneRecursively(_measure3DPreview);
      _measure3DPreview = null;
    }
  }

  function _update3DMeasureUI() {
    const b2 = document.getElementById('btn_3d_measure');
    const bf = document.getElementById('btn_3d_measure_floor');
    if (b2) b2.classList.toggle('active', _measure3DActive && _measureMode === 'two_point');
    if (bf) bf.classList.toggle('active', _measure3DActive && _measureMode === 'to_floor');
    ['surface', 'top', 'center', 'bottom'].forEach(r => {
      document.getElementById(`mref_${r}`)?.classList.toggle('active', _measureRefMode === r);
    });
    if (_renderer && _renderer.domElement) {
      _renderer.domElement.style.cursor = _measure3DActive ? 'crosshair' : 'grab';
    }
    const refLabel = { surface: '表面', top: '管頂 TOP', center: '管中心 CL', bottom: '管底 BOP' }[_measureRefMode] || '表面';
    const bar = document.getElementById('statusbar-3d');
    if (bar) {
      const span = bar.querySelector('span');
      if (span) {
        if (!_measure3DActive) {
          span.textContent = '左鍵旋轉 · 滾輪縮放 · 右鍵平移 · 點擊機櫃開關前門';
        } else if (_measureMode === 'to_floor') {
          span.textContent = `3D 對地淨高模式 [${refLabel}]：點擊管路／Busway／設備直接量測對地高度（Esc 結束）`;
        } else {
          span.textContent = _measure3DPts.length === 1
            ? `3D 兩面量測 [${refLabel}]：請點擊第 2 個設備面（被量測設備會變色 · Esc 取消）`
            : `3D 兩面量測 [${refLabel}]：請點擊第 1 個設備面（懸停即變色標示 · Esc 結束）`;
        }
      }
    }
  }

  function setMeasureRef(ref) {
    if (['surface', 'top', 'center', 'bottom'].includes(ref)) {
      _measureRefMode = ref;
      _update3DMeasureUI();
    }
  }

  function toggleMeasure(arg) {
    if (arg === 'two_point' || arg === 'to_floor') {
      if (_measure3DActive && _measureMode === arg) {
        _measure3DActive = false;
      } else {
        _measure3DActive = true;
        _measureMode = arg;
        // 切到對地淨高時，若原本在「表面」自動幫切換成「管底 (BOP)」，最符合管路淨高審查
        if (arg === 'to_floor' && _measureRefMode === 'surface') _measureRefMode = 'bottom';
      }
    } else {
      _measure3DActive = (arg !== undefined) ? !!arg : !_measure3DActive;
    }
    _measure3DPts = [];
    _clearPreviewMeasure();
    if (!_measure3DActive) {
      _updateSnapMarker(null);
      _clearHighlightSlot('hover');
      _clearHighlightSlot('pick1');
    }
    _update3DMeasureUI();
  }

  function clearMeasures() {
    _measure3DPts = [];
    _clearPreviewMeasure();
    _clearHighlightSlot('hover');
    _clearHighlightSlot('pick1');
    if (_measure3DGroup && _scene3) {
      _scene3.remove(_measure3DGroup);
      _clearSceneRecursively(_measure3DGroup);
      _measure3DGroup = null;
    }
    _update3DMeasureUI();
  }

  // ── 3D 選取與垂直高程調整（V1.8 Phase 3） ─────────────────────────
  const _ELEV_LINE_TYPES = new Set(['pipe', 'cable_tray', 'busway', 'duct']);
  let _elevSel = null;        // { objId, segIdx, mode: 'line'|'segment', anchorWorld: THREE.Vector3 }
  let _elevGizmoGroup = null; // THREE.Group（Z 軸拖曳把手）
  let _elevDrag3D = null;     // { startPlaneY, origElev, origPoints, rootGroup, origRootY, moved, pushed }
  let _justDraggedElev3D = false;

  function _findClosestSegIdx(obj, xMm, yMm) {
    if (!obj || !Array.isArray(obj.points) || obj.points.length < 2) return 0;
    let best = 0, bestD = Infinity;
    for (let i = 0; i < obj.points.length - 1; i++) {
      const a = obj.points[i], b = obj.points[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
      if (l2 < 100) continue; // 略過垂直立管，優先選取水平管段
      const u = Math.max(0, Math.min(1, ((xMm - a.x) * dx + (yMm - a.y) * dy) / l2));
      const d = Math.hypot(xMm - (a.x + dx * u), yMm - (a.y + dy * u));
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  function _getObjElevMm(obj, segIdx) {
    if (!obj) return 0;
    if (_ELEV_LINE_TYPES.has(obj.type) && Array.isArray(obj.points) && obj.points.length >= 2) {
      const idx = Math.max(0, Math.min(obj.points.length - 2, segIdx || 0));
      const p0 = obj.points[idx], p1 = obj.points[idx + 1];
      if (typeof p0?.z === 'number' && typeof p1?.z === 'number') return Math.round((p0.z + p1.z) / 2);
      if (typeof p0?.z === 'number') return Math.round(p0.z);
    }
    return Math.round(typeof obj.elevation === 'number' ? obj.elevation : 2400);
  }

  function _ensureLineNodeZs(obj) {
    if (!obj || !Array.isArray(obj.points)) return;
    const def = typeof obj.elevation === 'number' ? obj.elevation : 2400;
    obj.points.forEach(pt => { if (typeof pt.z !== 'number') pt.z = def; });
  }

  function _findConnectedZAtXY(obj, xMm, yMm, tolMm = 120) {
    if (!_state || !Array.isArray(_state.objects)) return null;
    let bestD = tolMm, bestZ = null;
    for (const o of _state.objects) {
      if (!o || sameId(o.id, obj.id) || o.type !== obj.type) continue;
      if ((o.floor ?? 0) !== (obj.floor ?? 0)) continue;
      if (!Array.isArray(o.points) || o.points.length < 2) continue;
      const defZ = typeof o.elevation === 'number' ? o.elevation : 2400;
      for (let i = 0; i < o.points.length - 1; i++) {
        const a = o.points[i], b = o.points[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
        const u = l2 > 0 ? Math.max(0, Math.min(1, ((xMm - a.x) * dx + (yMm - a.y) * dy) / l2)) : 0;
        const d = Math.hypot(xMm - (a.x + dx * u), yMm - (a.y + dy * u));
        if (d < bestD) {
          bestD = d;
          const za = typeof a.z === 'number' ? a.z : defZ;
          const zb = typeof b.z === 'number' ? b.z : defZ;
          bestZ = Math.round(za + (zb - za) * u);
        }
      }
    }
    return bestZ;
  }

  function _autoConnectRisersOnElevChange(obj, segIdx, mode) {
    if (!obj || !_ELEV_LINE_TYPES.has(obj.type) || !Array.isArray(obj.points) || obj.points.length < 2) return segIdx;
    _ensureLineNodeZs(obj);
    let idx = Math.max(0, Math.min(obj.points.length - 2, segIdx || 0));

    // 1. 僅調此段且前後還有其他水平段：若相鄰節點不在同一 XY，插入垂直轉折節點維持 90° 立管
    if (mode === 'segment') {
      if (idx > 0) {
        const pPrev = obj.points[idx - 1], pCur = obj.points[idx];
        if (Math.hypot(pCur.x - pPrev.x, pCur.y - pPrev.y) > 10 && Math.abs(pCur.z - pPrev.z) > 1) {
          obj.points.splice(idx, 0, { x: pCur.x, y: pCur.y, z: pPrev.z });
          idx += 1;
        }
      }
      if (idx + 1 < obj.points.length - 1) {
        const pEnd = obj.points[idx + 1], pNext = obj.points[idx + 2];
        if (Math.hypot(pNext.x - pEnd.x, pNext.y - pEnd.y) > 10 && Math.abs(pNext.z - pEnd.z) > 1) {
          obj.points.splice(idx + 2, 0, { x: pEnd.x, y: pEnd.y, z: pNext.z });
        }
      }
    }

    // 2. 起點若接在另一條同類管線上（端點或 T 字分支），自動延伸垂直立管接回鄰管高程
    const touchStart = (mode === 'line' || idx === 0 || (idx === 1 && Math.hypot(obj.points[1].x - obj.points[0].x, obj.points[1].y - obj.points[0].y) < 10));
    if (touchStart) {
      const p0 = obj.points[0], p1 = obj.points[1];
      const sameXY01 = Math.hypot(p1.x - p0.x, p1.y - p0.y) < 10;
      const connZ = _findConnectedZAtXY(obj, p0.x, p0.y);
      if (connZ !== null) {
        if (sameXY01) {
          if (Math.abs(p1.z - connZ) <= 1 && obj.points.length > 2) {
            obj.points.shift();
            if (idx > 0) idx -= 1;
          } else {
            p0.z = connZ;
          }
        } else if (Math.abs(p0.z - connZ) > 1) {
          obj.points.unshift({ x: p0.x, y: p0.y, z: connZ });
          idx += 1;
        }
      }
    }

    // 3. 終點若接在另一條同類管線上（端點或 T 字分支），自動延伸垂直立管接回鄰管高程
    const last = obj.points.length - 1;
    const touchEnd = (mode === 'line' || idx + 1 === last || (idx + 2 === last && Math.hypot(obj.points[last].x - obj.points[last - 1].x, obj.points[last].y - obj.points[last - 1].y) < 10));
    if (touchEnd && obj.points.length >= 2) {
      const l = obj.points.length - 1;
      const pLast = obj.points[l], pPrev = obj.points[l - 1];
      const sameXY = Math.hypot(pLast.x - pPrev.x, pLast.y - pPrev.y) < 10;
      const connZ = _findConnectedZAtXY(obj, pLast.x, pLast.y);
      if (connZ !== null) {
        if (sameXY) {
          if (Math.abs(pPrev.z - connZ) <= 1 && obj.points.length > 2) {
            obj.points.pop();
          } else {
            pLast.z = connZ;
          }
        } else if (Math.abs(pLast.z - connZ) > 1) {
          obj.points.push({ x: pLast.x, y: pLast.y, z: connZ });
        }
      }
    }

    obj.elevation = obj.points[0].z;
    if (typeof ElevEdit !== 'undefined' && ElevEdit.syncHostedAccessories) {
      ElevEdit.syncHostedAccessories([obj.id], false);
    }
    return idx;
  }

  function _applyElevValue3D(obj, segIdx, mode, targetElevMm, pushSnap = true) {
    if (!obj) return false;
    if (typeof isObjectLocked === 'function' && isObjectLocked(obj)) return false;
    const val = Math.max(0, Math.round(Number(targetElevMm) || 0));
    if (pushSnap && typeof History !== 'undefined' && History.pushSnapshot) {
      History.pushSnapshot('3d-edit-elev');
    }
    if (_ELEV_LINE_TYPES.has(obj.type) && Array.isArray(obj.points) && obj.points.length >= 2) {
      _ensureLineNodeZs(obj);
      const idx = Math.max(0, Math.min(obj.points.length - 2, segIdx || 0));
      if (mode === 'segment') {
        obj.points[idx].z = val;
        obj.points[idx + 1].z = val;
        if (idx === 0) obj.elevation = val;
      } else {
        const cur = _getObjElevMm(obj, idx);
        const delta = val - cur;
        obj.points.forEach(pt => { pt.z = Math.max(0, Math.round(pt.z + delta)); });
        obj.elevation = obj.points[0].z;
      }
      if (typeof ElevEdit !== 'undefined' && ElevEdit.syncHostedAccessories) {
        ElevEdit.syncHostedAccessories([obj.id], false);
      }
    } else {
      obj.elevation = val;
    }
    return true;
  }

  function _findConnectedPt3D(obj, pt) {
    if (!_state || !Array.isArray(_state.objects) || !pt) return null;
    const pz = typeof pt.z === 'number' ? pt.z : (obj.elevation ?? 2400);
    for (const o of _state.objects) {
      if (!o || sameId(o.id, obj.id) || o.type !== obj.type) continue;
      if ((o.floor ?? 0) !== (obj.floor ?? 0)) continue;
      if (!Array.isArray(o.points) || o.points.length < 2) continue;
      const defZ = typeof o.elevation === 'number' ? o.elevation : 2400;
      for (const op of [o.points[0], o.points[o.points.length - 1]]) {
        const oz = typeof op.z === 'number' ? op.z : defZ;
        if (Math.hypot(op.x - pt.x, op.y - pt.y) < 120 && Math.abs(oz - pz) < 120) {
          return { x: op.x, y: op.y, z: oz };
        }
      }
    }
    return null;
  }

  function _applyXYMove3D(obj, segIdx, mode, dxMm, dyMm, pushSnap = true) {
    if (!obj) return false;
    if (typeof isObjectLocked === 'function' && isObjectLocked(obj)) return false;
    const dx = Math.round(dxMm || 0), dy = Math.round(dyMm || 0);
    if (!dx && !dy) return false;
    if (pushSnap && typeof History !== 'undefined' && History.pushSnapshot) {
      History.pushSnapshot('3d-move-xy');
    }
    if (_ELEV_LINE_TYPES.has(obj.type) && Array.isArray(obj.points) && obj.points.length >= 2) {
      _ensureLineNodeZs(obj);
      const idx = Math.max(0, Math.min(obj.points.length - 2, segIdx || 0));
      const conn0 = _findConnectedPt3D(obj, obj.points[0]);
      const connLast = _findConnectedPt3D(obj, obj.points[obj.points.length - 1]);

      if (mode === 'segment') {
        obj.points[idx].x += dx; obj.points[idx].y += dy;
        obj.points[idx + 1].x += dx; obj.points[idx + 1].y += dy;
      } else {
        // 若頭尾已經是連接鄰管的延伸端點，只移動中間主段讓連接段自動拉伸
        const startAnchored = conn0 && obj.points.length >= 3 && Math.hypot(obj.points[1].x - obj.points[0].x, obj.points[1].y - obj.points[0].y) > 10;
        const endAnchored = connLast && obj.points.length >= 3 && Math.hypot(obj.points[obj.points.length - 1].x - obj.points[obj.points.length - 2].x, obj.points[obj.points.length - 1].y - obj.points[obj.points.length - 2].y) > 10;
        const sIdx = startAnchored ? 1 : 0;
        const eIdx = endAnchored ? obj.points.length - 2 : obj.points.length - 1;
        for (let i = sIdx; i <= eIdx; i++) {
          obj.points[i].x += dx;
          obj.points[i].y += dy;
        }
      }
      if (conn0 && Math.hypot(obj.points[0].x - conn0.x, obj.points[0].y - conn0.y) > 20) {
        obj.points.unshift({ x: conn0.x, y: conn0.y, z: conn0.z });
      }
      const l = obj.points.length - 1;
      if (connLast && Math.hypot(obj.points[l].x - connLast.x, obj.points[l].y - connLast.y) > 20) {
        obj.points.push({ x: connLast.x, y: connLast.y, z: connLast.z });
      }
      obj.x = obj.points[0].x; obj.y = obj.points[0].y;
      if (typeof ElevEdit !== 'undefined' && ElevEdit.syncHostedAccessories) {
        ElevEdit.syncHostedAccessories([obj.id], false);
      }
    } else {
      obj.x = (obj.x || 0) + dx;
      obj.y = (obj.y || 0) + dy;
    }
    return true;
  }

  function adjustSelectedXY(dxMm, dyMm) {
    if (!_elevSel || !_state) return false;
    const obj = _state.objects.find(o => sameId(o.id, _elevSel.objId));
    if (!obj) return false;
    const prevLen = Array.isArray(obj.points) ? obj.points.length : 0;
    const ok = _applyXYMove3D(obj, _elevSel.segIdx, _elevSel.mode, dxMm, dyMm, true);
    if (!ok) return false;
    if (Array.isArray(obj.points) && obj.points.length > prevLen && _elevSel.segIdx === 0) {
      _elevSel.segIdx = 1;
    }
    if (_elevSel.clickXZ) {
      _elevSel.clickXZ.x += (dxMm || 0) / 1000;
      _elevSel.clickXZ.z += (dyMm || 0) / 1000;
    }
    build();
    if (typeof App !== 'undefined' && App.redraw) App.redraw();
    if (typeof Section !== 'undefined' && Section.render) Section.render();
    return true;
  }

  function _computeObjAnchor3D(obj, segIdx) {
    const flY = (_floorYOffset && obj.floor != null) ? (_floorYOffset[obj.floor] ?? 0) : 0;
    const zMm = _getObjElevMm(obj, segIdx);
    if (_ELEV_LINE_TYPES.has(obj.type) && Array.isArray(obj.points) && obj.points.length >= 2) {
      const idx = Math.max(0, Math.min(obj.points.length - 2, segIdx || 0));
      const a = obj.points[idx], b = obj.points[idx + 1];
      let ax = (a.x + b.x) / 2, ay = (a.y + b.y) / 2;
      if (_elevSel?.clickXZ) {
        const cx = _elevSel.clickXZ.x * 1000, cy = _elevSel.clickXZ.z * 1000;
        const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
        if (l2 > 100) {
          const u = Math.max(0.05, Math.min(0.95, ((cx - a.x) * dx + (cy - a.y) * dy) / l2));
          ax = a.x + dx * u; ay = a.y + dy * u;
        }
      }
      const centerOff = (obj.type === 'cable_tray' || obj.type === 'busway') ? ((obj.h || 100) / 2000) : 0;
      return new THREE.Vector3(ax / 1000, flY + zMm / 1000 + centerOff + 0.15, ay / 1000);
    }
    const hM = (obj.h || OBJ_HEIGHT[obj.type] || 2000) / 1000;
    return new THREE.Vector3((obj.x || 0) / 1000, flY + zMm / 1000 + hM + 0.25, (obj.y || 0) / 1000);
  }

  function _clearElevGizmo() {
    if (_elevGizmoGroup && _scene3) {
      _scene3.remove(_elevGizmoGroup);
    }
    _elevGizmoGroup = null;
  }

  function _refreshElevGizmo() {
    _clearElevGizmo();
    if (!_elevSel || !_scene3 || !_state) return;
    const obj = _state.objects.find(o => sameId(o.id, _elevSel.objId));
    if (!obj) { _elevSel = null; _updateElevHud(); return; }
    const anchor = _computeObjAnchor3D(obj, _elevSel.segIdx);
    _elevSel.anchorWorld = anchor;

    const grp = new THREE.Group();
    grp.position.copy(anchor);
    const _makeAxis = (axis, colorHex, dirVec) => {
      const m = new THREE.MeshBasicMaterial({ color: colorHex, depthTest: false, transparent: true, opacity: 0.95 });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 10), m);
      shaft.position.copy(dirVec).multiplyScalar(0.24);
      shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirVec);
      shaft.userData = { isElevGizmo: true, gizmoAxis: axis };
      shaft.renderOrder = 999;

      const cPos = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 12), m);
      cPos.position.copy(dirVec).multiplyScalar(0.68);
      cPos.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirVec);
      cPos.userData = { isElevGizmo: true, gizmoAxis: axis };
      cPos.renderOrder = 999;

      const cNeg = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 12), m);
      cNeg.position.copy(dirVec).multiplyScalar(-0.2);
      cNeg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirVec.clone().negate());
      cNeg.userData = { isElevGizmo: true, gizmoAxis: axis };
      cNeg.renderOrder = 999;
      grp.add(shaft, cPos, cNeg);
    };
    _makeAxis('z', 0xf59e0b, new THREE.Vector3(0, 1, 0)); // 垂直高程（琥珀）
    _makeAxis('x', 0xef4444, new THREE.Vector3(1, 0, 0)); // 左右 X（紅）
    _makeAxis('y', 0x38bdf8, new THREE.Vector3(0, 0, 1)); // 前後 Y（藍）

    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, depthTest: false, transparent: true, opacity: 0.85 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.018, 8, 24), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.userData = { isElevGizmo: true, gizmoAxis: 'z' };
    ring.renderOrder = 999;
    grp.add(ring);
    _scene3.add(grp);
    _elevGizmoGroup = grp;
    _updateElevHud();
  }

  function _ensureElevHudEl() {
    const host = document.getElementById('view-t3') || document.getElementById('view-3d');
    if (!host) return null;
    let el = document.getElementById('three-elev-hud');
    if (!el) {
      el = document.createElement('div');
      el.id = 'three-elev-hud';
      el.style.cssText = [
        'position:absolute', 'bottom:16px', 'left:50%', 'transform:translateX(-50%)',
        'z-index:25', 'display:none', 'align-items:center', 'gap:8px', 'flex-wrap:wrap',
        'background:rgba(15,23,42,0.92)', 'border:1px solid rgba(245,158,11,0.55)',
        'border-radius:8px', 'padding:7px 12px', 'color:#e2e8f0', 'font-size:12px',
        'box-shadow:0 8px 24px rgba(0,0,0,0.45)', 'backdrop-filter:blur(6px)'
      ].join(';');
      host.appendChild(el);
    }
    return el;
  }

  function _updateElevHud() {
    const el = _ensureElevHudEl();
    if (!el) return;
    if (!_elevSel || !_state) { el.style.display = 'none'; return; }
    const obj = _state.objects.find(o => sameId(o.id, _elevSel.objId));
    if (!obj) { el.style.display = 'none'; return; }
    const elevMm = _getObjElevMm(obj, _elevSel.segIdx);
    const isLine = _ELEV_LINE_TYPES.has(obj.type);
    const name = obj.label || (typeof getObjDef === 'function' ? getObjDef(obj.type)?.label : '') || obj.type;
    el.style.display = 'flex';
    el.innerHTML = `
      <span style="color:#fbbf24;font-weight:600;">↕ ${name}</span>
      <span style="color:#94a3b8;">高程</span>
      <input id="three-elev-input" type="number" step="50" value="${elevMm}"
        style="width:74px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:2px 6px;font-size:12px;text-align:right;" />
      <span style="color:#94a3b8;">mm（${(elevMm / 1000).toFixed(2)} m）</span>
      <button type="button" data-dz="-300" style="padding:2px 7px;background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:4px;cursor:pointer;">-300</button>
      <button type="button" data-dz="-100" style="padding:2px 7px;background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:4px;cursor:pointer;">-100</button>
      <button type="button" data-dz="100" style="padding:2px 7px;background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:4px;cursor:pointer;">+100</button>
      <button type="button" data-dz="300" style="padding:2px 7px;background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:4px;cursor:pointer;">+300</button>
      <span style="color:#ef4444;margin-left:4px;">X</span>
      <button type="button" data-dx="-100" style="padding:2px 6px;background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:4px;cursor:pointer;">-100</button>
      <button type="button" data-dx="100" style="padding:2px 6px;background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:4px;cursor:pointer;">+100</button>
      <span style="color:#38bdf8;">Y</span>
      <button type="button" data-dy="-100" style="padding:2px 6px;background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:4px;cursor:pointer;">-100</button>
      <button type="button" data-dy="100" style="padding:2px 6px;background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:4px;cursor:pointer;">+100</button>
      ${isLine ? `<button type="button" id="three-elev-mode" style="padding:2px 8px;background:${_elevSel.mode === 'segment' ? '#0369a1' : '#1e293b'};color:#e2e8f0;border:1px solid #38bdf8;border-radius:4px;cursor:pointer;">${_elevSel.mode === 'segment' ? `僅此段 (#${_elevSel.segIdx + 1})` : '整條平移'}</button>` : ''}
      <button type="button" id="three-elev-close" title="取消選取" style="padding:2px 6px;background:transparent;color:#94a3b8;border:none;cursor:pointer;">✕</button>
    `;
    const inp = el.querySelector('#three-elev-input');
    if (inp) {
      inp.addEventListener('change', () => {
        const v = Number(inp.value);
        if (isFinite(v)) _commitElevChange3D(v);
      });
      inp.addEventListener('keydown', ev => {
        if (ev.key === 'Enter') {
          const v = Number(inp.value);
          if (isFinite(v)) _commitElevChange3D(v);
        }
      });
    }
    el.querySelectorAll('button[data-dz]').forEach(btn => {
      btn.addEventListener('click', () => adjustSelectedElev(Number(btn.dataset.dz)));
    });
    el.querySelectorAll('button[data-dx]').forEach(btn => {
      btn.addEventListener('click', () => adjustSelectedXY(Number(btn.dataset.dx), 0));
    });
    el.querySelectorAll('button[data-dy]').forEach(btn => {
      btn.addEventListener('click', () => adjustSelectedXY(0, Number(btn.dataset.dy)));
    });
    const modeBtn = el.querySelector('#three-elev-mode');
    if (modeBtn) {
      modeBtn.addEventListener('click', () => {
        _elevSel.mode = _elevSel.mode === 'segment' ? 'line' : 'segment';
        _updateElevHud();
      });
    }
    const closeBtn = el.querySelector('#three-elev-close');
    if (closeBtn) closeBtn.addEventListener('click', clearElevSelection);
  }

  function _commitElevChange3D(targetElevMm) {
    if (!_elevSel || !_state) return false;
    const obj = _state.objects.find(o => sameId(o.id, _elevSel.objId));
    if (!obj) return false;
    const ok = _applyElevValue3D(obj, _elevSel.segIdx, _elevSel.mode, targetElevMm, true);
    if (!ok) return false;
    _elevSel.segIdx = _autoConnectRisersOnElevChange(obj, _elevSel.segIdx, _elevSel.mode);
    build();
    if (typeof App !== 'undefined' && App.redraw) App.redraw();
    if (typeof Section !== 'undefined' && Section.render) Section.render();
    return true;
  }

  function adjustSelectedElev(deltaMm) {
    if (!_elevSel || !_state) return false;
    const obj = _state.objects.find(o => sameId(o.id, _elevSel.objId));
    if (!obj) return false;
    const cur = _getObjElevMm(obj, _elevSel.segIdx);
    return _commitElevChange3D(cur + Number(deltaMm || 0));
  }

  function selectForElev(objId, segIdx = 0, mode = null, clickXZ = null) {
    if (!_state) return false;
    const obj = _state.objects.find(o => sameId(o.id, objId));
    if (!obj) return false;
    const isLine = _ELEV_LINE_TYPES.has(obj.type);
    const autoMode = mode || (isLine && Array.isArray(obj.points) && obj.points.length > 2 ? 'segment' : 'line');
    _elevSel = { objId: obj.id, segIdx: segIdx || 0, mode: autoMode, clickXZ, anchorWorld: null };
    if (typeof selectObject === 'function') selectObject(obj.id);
    _refreshElevGizmo();
    return true;
  }

  function clearElevSelection() {
    _elevSel = null;
    _clearElevGizmo();
    _updateElevHud();
  }

  function _raycastVertPlaneY(e, anchorWorld) {
    if (!_renderer || !_camera || !anchorWorld) return null;
    const rect = _renderer.domElement.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouse, _camera);
    const dir = new THREE.Vector3();
    _camera.getWorldDirection(dir);
    dir.y = 0;
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    dir.normalize();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(dir, anchorWorld);
    const hit = new THREE.Vector3();
    return raycaster.ray.intersectPlane(plane, hit) ? hit.y : null;
  }

  function _raycastHorizPlaneXZ(e, anchorWorld) {
    if (!_renderer || !_camera || !anchorWorld) return null;
    const rect = _renderer.domElement.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouse, _camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -anchorWorld.y);
    const hit = new THREE.Vector3();
    return raycaster.ray.intersectPlane(plane, hit) ? { x: hit.x, z: hit.z } : null;
  }

  function _on3DPointerDown(e) {
    if (typeof SectionBox3D !== 'undefined' && (SectionBox3D.isDragging() || SectionBox3D.isHovered())) return;
    if (e.button === 0 && !_measure3DActive && _elevGizmoGroup && _elevSel && _renderer && _camera) {
      const rect = _renderer.domElement.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, _camera);
      const gizmoHits = raycaster.intersectObjects(_elevGizmoGroup.children, true);
      if (gizmoHits.length > 0) {
        const axis = gizmoHits[0].object.userData?.gizmoAxis || 'z';
        const obj = _state?.objects?.find(o => sameId(o.id, _elevSel.objId));
        if (obj && !(typeof isObjectLocked === 'function' && isObjectLocked(obj))) {
          const startPlaneY = axis === 'z' ? _raycastVertPlaneY(e, _elevSel.anchorWorld) : null;
          const startXZ = axis !== 'z' ? _raycastHorizPlaneXZ(e, _elevSel.anchorWorld) : null;
          if ((axis === 'z' && startPlaneY !== null) || (axis !== 'z' && startXZ !== null)) {
            _ensureLineNodeZs(obj);
            const rootGroup = _meshes.find(m => sameId(m.userData?.objId, obj.id)) || null;
            _elevDrag3D = {
              obj, axis, startPlaneY, startXZ,
              origElev: _getObjElevMm(obj, _elevSel.segIdx),
              origX: obj.x || 0, origY: obj.y || 0,
              origPoints: Array.isArray(obj.points) ? obj.points.map(p => ({ ...p })) : null,
              origAnchor: _elevSel.anchorWorld.clone(),
              rootGroup,
              origRootPos: rootGroup ? rootGroup.position.clone() : new THREE.Vector3(),
              lastDxMm: 0, lastDyMm: 0,
              moved: false, pushed: false,
            };
            if (_controls) _controls.enabled = false;
            try { _renderer.domElement.setPointerCapture(e.pointerId); } catch {}
            return;
          }
        }
      }
    }
    _measureDownPos = { x: e.clientX, y: e.clientY };
  }

  function _on3DPointerUp(e) {
    if (!_elevDrag3D) return;
    if (_controls) _controls.enabled = true;
    const wasMoved = _elevDrag3D.moved;
    const dragAxis = _elevDrag3D.axis;
    const dragObj = _elevDrag3D.obj;
    const dxMm = _elevDrag3D.lastDxMm || 0;
    const dyMm = _elevDrag3D.lastDyMm || 0;
    const origPoints = _elevDrag3D.origPoints;
    const origX = _elevDrag3D.origX;
    const origY = _elevDrag3D.origY;
    _elevDrag3D = null;
    if (wasMoved) {
      if (_elevSel && dragObj) {
        if (dragAxis === 'z') {
          _elevSel.segIdx = _autoConnectRisersOnElevChange(dragObj, _elevSel.segIdx, _elevSel.mode);
        } else {
          // 還原為拖曳前位置再呼叫 _applyXYMove3D，確保端點自動延伸連接
          if (origPoints && Array.isArray(dragObj.points)) {
            dragObj.points = origPoints.map(p => ({ ...p }));
          } else {
            dragObj.x = origX; dragObj.y = origY;
          }
          const prevLen = Array.isArray(dragObj.points) ? dragObj.points.length : 0;
          _applyXYMove3D(dragObj, _elevSel.segIdx, _elevSel.mode, dxMm, dyMm, false);
          if (Array.isArray(dragObj.points) && dragObj.points.length > prevLen && _elevSel.segIdx === 0) {
            _elevSel.segIdx = 1;
          }
          if (_elevSel.clickXZ) {
            _elevSel.clickXZ.x += dxMm / 1000;
            _elevSel.clickXZ.z += dyMm / 1000;
          }
        }
      }
      _justDraggedElev3D = true;
      setTimeout(() => { _justDraggedElev3D = false; }, 80);
      build();
      if (typeof App !== 'undefined' && App.redraw) App.redraw();
      if (typeof Section !== 'undefined' && Section.render) Section.render();
    }
    if (_renderer && _renderer.domElement) _renderer.domElement.style.cursor = 'default';
  }

  function _on3DKeyDown(e) {
    const view3d = document.getElementById('view-3d');
    if (!view3d || view3d.classList.contains('hidden')) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    if (e.key === 'm' || e.key === 'M') {
      toggleMeasure('two_point');
    } else if (e.key === 'b' || e.key === 'B') {
      toggleSectionBox();
    } else if (e.key === 'Escape' && _measure3DActive) {
      if (_measure3DPts.length > 0) {
        _measure3DPts = [];
        _clearPreviewMeasure();
        _clearHighlightSlot('pick1');
        _update3DMeasureUI();
      } else {
        toggleMeasure(false);
      }
    }
  }

  const _SHELL_TYPES_3D = new Set(['container20', 'container40', 'hot_contain', 'raised_floor']);
  function _pickBest3DHit(intersects) {
    if (!intersects || !intersects.length) return null;
    const resolve = (hit) => {
      let p = hit.object;
      while (p && !p.userData.objId && p.parent && p.parent !== _scene3) p = p.parent;
      const obj = (p && p.userData.objId && _state?.objects) ? _state.objects.find(o => sameId(o.id, p.userData.objId)) : null;
      return { hit, p, obj };
    };
    const resolved = intersects.map(resolve);
    const inner = resolved.find(r => r.obj && !_SHELL_TYPES_3D.has(r.obj.type));
    return inner || resolved[0];
  }

  // ── 3D 滑鼠點擊事件 (兩面量測 / 對地淨高 / Raycaster 開門 / 高程選取) ──
  function _on3DClick(e) {
    if (_justDraggedElev3D) return;
    if (typeof SectionBox3D !== 'undefined' && (SectionBox3D.isDragging() || SectionBox3D.wasJustDragged())) return;
    if (_measure3DActive) {
      if (_measureDownPos && Math.hypot(e.clientX - _measureDownPos.x, e.clientY - _measureDownPos.y) > 5) return;
      const ref = _raycastMeasureRef(e, _measure3DPts[0] || null);
      if (!ref) return;

      if (_measureMode === 'to_floor') {
        const pt = ref.point;
        const floorY = _getFloorElevationBelow(pt.y);
        const pFloor = new THREE.Vector3(pt.x, floorY, pt.z);
        const refTag = { surface: '表面對地', top: 'TOP', center: 'CL', bottom: 'BOP' }[_measureRefMode] || '對地';
        const grp = _ensureMeasureGroup();
        if (grp) grp.add(_createMeasureVisual(pt, pFloor, false, refTag));
        _update3DMeasureUI();
        return;
      }

      if (_measure3DPts.length === 0) {
        _measure3DPts = [ref];
        _highlightHitTarget(ref.hit, 0x22d3ee, 'pick1');
        _clearHighlightSlot('hover');
      } else {
        const { a, b } = _computeFaceToFaceEndpoints(_measure3DPts[0], ref, e.shiftKey);
        const grp = _ensureMeasureGroup();
        if (grp) grp.add(_createMeasureVisual(a, b, false));
        _measure3DPts = [];
        _clearPreviewMeasure();
        _clearHighlightSlot('pick1');
        _clearHighlightSlot('hover');
      }
      _update3DMeasureUI();
      return;
    }

    if (_measureDownPos && Math.hypot(e.clientX - _measureDownPos.x, e.clientY - _measureDownPos.y) > 5) return;
    const rect = _renderer.domElement.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, _camera);
    if (_elevGizmoGroup && raycaster.intersectObjects(_elevGizmoGroup.children, true).length > 0) return;
    const hasSB = typeof SectionBox3D !== 'undefined';
    const intersects = raycaster.intersectObjects(_meshes, true).filter(h => !hasSB || SectionBox3D.contains(h.point));
    
    if (intersects.length > 0) {
      const picked = _pickBest3DHit(intersects);
      if (picked && picked.obj) {
        const obj = picked.obj;
        if (obj.type === 'rack') obj.doorOpen = !obj.doorOpen;
        const pt = picked.hit.point;
        const segIdx = _ELEV_LINE_TYPES.has(obj.type) ? _findClosestSegIdx(obj, pt.x * 1000, pt.z * 1000) : 0;
        if (!(typeof isObjectLocked === 'function' && isObjectLocked(obj))) {
          selectForElev(obj.id, segIdx, null, { x: pt.x, z: pt.z });
        }
      }
    } else {
      clearElevSelection();
    }
  }

  // ── 3D 滑鼠懸停即時檢驗 HUD 與高亮框 (Throttled by rAF，避免高頻率重建 WebGL 貼圖導致閃爍) ──
  let _lastMoveEvent = null;
  function _on3DPointerMove(e) {
    if (_elevDrag3D && _elevSel) {
      const axis = _elevDrag3D.axis || 'z';
      const step = e.shiftKey ? 1 : 10;
      const obj = _elevDrag3D.obj;
      if (axis === 'z') {
        const planeY = _raycastVertPlaneY(e, _elevSel.anchorWorld);
        if (planeY !== null) {
          const dyMm = (planeY - _elevDrag3D.startPlaneY) * 1000;
          if (Math.abs(dyMm) > 5) _elevDrag3D.moved = true;
          if (_elevDrag3D.moved) {
            if (!_elevDrag3D.pushed && typeof History !== 'undefined' && History.pushSnapshot) {
              History.pushSnapshot('3d-edit-elev');
              _elevDrag3D.pushed = true;
            }
            const deltaMm = Math.round(dyMm / step) * step;
            if (_elevDrag3D.origPoints && Array.isArray(obj.points)) {
              _elevDrag3D.origPoints.forEach((pt, idx) => { if (obj.points[idx]) obj.points[idx].z = pt.z; });
            } else {
              obj.elevation = _elevDrag3D.origElev;
            }
            const targetMm = Math.max(0, _elevDrag3D.origElev + deltaMm);
            const actualDelta = targetMm - _elevDrag3D.origElev;
            _applyElevValue3D(obj, _elevSel.segIdx, _elevSel.mode, targetMm, false);
            if (_elevGizmoGroup) _elevGizmoGroup.position.y = _elevDrag3D.origAnchor.y + actualDelta / 1000;
            if (_elevDrag3D.rootGroup && (_elevSel.mode === 'line' || !_ELEV_LINE_TYPES.has(obj.type))) {
              _elevDrag3D.rootGroup.position.y = _elevDrag3D.origRootPos.y + actualDelta / 1000;
            }
            _updateElevHud();
          }
        }
        if (_renderer && _renderer.domElement) _renderer.domElement.style.cursor = 'ns-resize';
      } else {
        const xz = _raycastHorizPlaneXZ(e, _elevDrag3D.origAnchor);
        if (xz !== null) {
          const rawDx = axis === 'x' ? (xz.x - _elevDrag3D.startXZ.x) * 1000 : 0;
          const rawDy = axis === 'y' ? (xz.z - _elevDrag3D.startXZ.z) * 1000 : 0;
          if (Math.hypot(rawDx, rawDy) > 5) _elevDrag3D.moved = true;
          if (_elevDrag3D.moved) {
            if (!_elevDrag3D.pushed && typeof History !== 'undefined' && History.pushSnapshot) {
              History.pushSnapshot('3d-move-xy');
              _elevDrag3D.pushed = true;
            }
            const dxMm = Math.round(rawDx / step) * step;
            const dyMm = Math.round(rawDy / step) * step;
            _elevDrag3D.lastDxMm = dxMm;
            _elevDrag3D.lastDyMm = dyMm;
            if (_elevGizmoGroup) {
              _elevGizmoGroup.position.x = _elevDrag3D.origAnchor.x + dxMm / 1000;
              _elevGizmoGroup.position.z = _elevDrag3D.origAnchor.z + dyMm / 1000;
            }
            if (_elevDrag3D.rootGroup && (_elevSel.mode === 'line' || !_ELEV_LINE_TYPES.has(obj.type))) {
              _elevDrag3D.rootGroup.position.x = _elevDrag3D.origRootPos.x + dxMm / 1000;
              _elevDrag3D.rootGroup.position.z = _elevDrag3D.origRootPos.z + dyMm / 1000;
            }
          }
        }
        if (_renderer && _renderer.domElement) _renderer.domElement.style.cursor = 'move';
      }
      return;
    }
    _lastMoveEvent = e;
    if (_hoverThrottled) return;
    _hoverThrottled = true;
    requestAnimationFrame(() => {
      _hoverThrottled = false;
      const ev = _lastMoveEvent;
      if (!ev) return;
      if (typeof SectionBox3D !== 'undefined' && (SectionBox3D.isDragging() || SectionBox3D.isHovered())) {
        if (_hoverBoxHelper) _hoverBoxHelper.visible = false;
        const card = document.getElementById('three-hover-card');
        if (card) card.style.display = 'none';
        return;
      }
      if (_measure3DActive) {
        if (_hoverBoxHelper) _hoverBoxHelper.visible = false;
        const card = document.getElementById('three-hover-card');
        if (card) card.style.display = 'none';
        const ref = _raycastMeasureRef(ev, _measure3DPts[0] || null);
        _updateSnapMarker(ref);
        if (ref) {
          _highlightHitTarget(ref.hit, _measure3DPts.length === 1 ? 0xf59e0b : 0x22d3ee, 'hover');
        } else {
          _clearHighlightSlot('hover');
        }
        if (_measureMode === 'to_floor' && ref && _scene3) {
          _clearPreviewMeasure();
          const pt = ref.point;
          const floorY = _getFloorElevationBelow(pt.y);
          const refTag = { surface: '表面對地', top: 'TOP', center: 'CL', bottom: 'BOP' }[_measureRefMode] || '對地';
          _measure3DPreview = _createMeasureVisual(pt, new THREE.Vector3(pt.x, floorY, pt.z), true, refTag);
          _scene3.add(_measure3DPreview);
        } else if (_measureMode === 'two_point' && _measure3DPts.length === 1 && ref && _scene3) {
          _clearPreviewMeasure();
          const { a, b } = _computeFaceToFaceEndpoints(_measure3DPts[0], ref, ev.shiftKey);
          _measure3DPreview = _createMeasureVisual(a, b, true);
          _scene3.add(_measure3DPreview);
        }
        return;
      }
      _handleHover(ev);
    });
  }

  function _on3DPointerLeave() {
    if (_hoverBoxHelper) _hoverBoxHelper.visible = false;
    const card = document.getElementById('three-hover-card');
    if (card) card.style.display = 'none';
  }

  function _handleHover(e) {
    const card = document.getElementById('three-hover-card');
    if (!_renderer || !_camera || !_scene3) {
      if (card) card.style.display = 'none';
      return;
    }

    const rect = _renderer.domElement.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
      _on3DPointerLeave();
      return;
    }

    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, _camera);
    const hasSB = typeof SectionBox3D !== 'undefined';
    const intersects = raycaster.intersectObjects(_meshes, true).filter(h => !hasSB || SectionBox3D.contains(h.point));

    if (intersects.length > 0) {
      const picked = _pickBest3DHit(intersects);
      if (picked && picked.p && picked.obj) {
        let p = picked.p;
        const objId = picked.obj.id;
        const obj = picked.obj;
        if (obj) {
          // 找出最外層設備容器群組以計算外包圍盒
          let rootGroup = p;
          while (rootGroup.parent && rootGroup.parent !== _scene3) {
            rootGroup = rootGroup.parent;
          }

          if (_hoverBoxHelper) {
            _hoverBoxHelper.box.setFromObject(rootGroup);
            _hoverBoxHelper.visible = true;
          }

          if (card) {
            const meta = TYPE_BADGE[obj.type] || { badge: obj.type, cat: '通用設備', color: '#38bdf8' };
            const def = (typeof getObjDef === 'function') ? getObjDef(obj.type) : null;
            const typeLabel = def?.label || meta.badge;

            // 產生關鍵工程規格字串
            let specHtml = '';
            if (obj.type === 'cooling_tower') {
              const rt = ((obj.kw || 1200) / 3.517).toFixed(0);
              specHtml = `
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">排熱容量:</span><span style="font-variant-numeric:tabular-nums; color:#38bdf8; font-weight:bold;">${obj.kw || 1200} kW (${rt} RT)</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">水流量:</span><span style="font-variant-numeric:tabular-nums; color:#e2e8f0;">${obj.flowM3h || 210} m³/h</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">風機馬力:</span><span style="font-variant-numeric:tabular-nums; color:#e2e8f0;">${obj.fanKw || 15} kW</span></div>
              `;
            } else if (obj.type === 'pump_station') {
              const pumpLabels = { chwp_p: '冰水一次泵', chwp_s: '冰水二次泵', cwp: '冷卻水泵', tcs: 'TCS二次側泵' };
              const ptName = pumpLabels[obj.pumpType] || '循環泵';
              const totalKw = ((obj.motorKw || 18.5) * (obj.pumps || 1)).toFixed(1);
              specHtml = `
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">泵浦型式:</span><span style="color:#7dd3fc; font-weight:bold;">${ptName} (${obj.pumps || 1} 台)</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">額定總流量:</span><span style="font-variant-numeric:tabular-nums; color:#38bdf8; font-weight:bold;">${obj.flowM3h || 160} m³/h</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">揚程 / 馬達:</span><span style="font-variant-numeric:tabular-nums; color:#e2e8f0;">${obj.headM || 28} m / ${totalKw} kW</span></div>
              `;
            } else if (obj.type === 'plate_hex') {
              const hexLabels = { free_cool: '水側自然冷卻', isolation: '系統隔離換熱', heat_recovery: '廢熱回收' };
              specHtml = `
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">應用型式:</span><span style="color:#34d399; font-weight:bold;">${hexLabels[obj.hexType] || '板式換熱'}</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">換熱容量:</span><span style="font-variant-numeric:tabular-nums; color:#6ee7b7; font-weight:bold;">${obj.kw || 1000} kW</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">水阻壓降:</span><span style="font-variant-numeric:tabular-nums; color:#e2e8f0;">${obj.dpKpa || 45} kPa</span></div>
              `;
            } else if (obj.type === 'buffer_tank') {
              const tankLabels = { chw_tes: '冰水應急蓄冷槽', cdu_buffer: 'CDU二次側緩衝', expansion: '定壓膨脹水箱' };
              specHtml = `
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">槽體用途:</span><span style="color:#38bdf8; font-weight:bold;">${tankLabels[obj.tankType] || '蓄冷緩衝槽'}</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">有效蓄冷容積:</span><span style="font-variant-numeric:tabular-nums; color:#7dd3fc; font-weight:bold;">${obj.volumeM3 || 15} m³</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">應急維持時間:</span><span style="font-variant-numeric:tabular-nums; color:#fbbf24; font-weight:bold;">${obj.rideThroughMin || 10} 分鐘</span></div>
              `;
            } else if (obj.type === 'chiller') {
              specHtml = `
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">額定冷量:</span><span style="font-variant-numeric:tabular-nums; color:#60a5fa; font-weight:bold;">${obj.kw || 1000} kW</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">能效 COP:</span><span style="font-variant-numeric:tabular-nums; color:#34d399; font-weight:bold;">${obj.cop || 3.2}</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">壓縮機電功率:</span><span style="font-variant-numeric:tabular-nums; color:#e2e8f0;">${Math.round((obj.kw || 1000) / (obj.cop || 3.2))} kW</span></div>
              `;
            } else if (obj.type === 'drycooler') {
              specHtml = `
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">排熱容量:</span><span style="font-variant-numeric:tabular-nums; color:#2dd4bf; font-weight:bold;">${obj.kw || 800} kW</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">頂置風扇群:</span><span style="font-variant-numeric:tabular-nums; color:#e2e8f0;">${obj.fanCount || 8} 具</span></div>
              `;
            } else if (obj.type === 'rack' || obj.type === 'netrack') {
              const coolName = obj.cooling === 'liquid' ? '液冷' : obj.cooling === 'hybrid' ? '混合' : '氣冷';
              specHtml = `
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">IT 設計功耗:</span><span style="font-variant-numeric:tabular-nums; color:#fb923c; font-weight:bold;">${rackKw(obj)} kW</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">冷卻模式:</span><span style="color:#e2e8f0;">${coolName}</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">機架規格:</span><span style="font-variant-numeric:tabular-nums; color:#94a3b8;">${obj.u || 42}U · ${obj.w}x${obj.d}mm</span></div>
              `;
            } else if (obj.type === 'cdu') {
              specHtml = `
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">額定冷量:</span><span style="font-variant-numeric:tabular-nums; color:#c084fc; font-weight:bold;">${obj.kw || 800} kW</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">二次側供回溫:</span><span style="font-variant-numeric:tabular-nums; color:#e2e8f0;">${obj.supplyT || 45}°C → ${obj.returnT || 55}°C</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">冷卻介質:</span><span style="color:#e2e8f0;">${obj.coolant === 'water' ? '純水' : 'PG25%'}</span></div>
              `;
            } else if (obj.type === 'crac' || obj.type === 'fanwall' || obj.type === 'inrow' || obj.type === 'sidecar') {
              const defKw = obj.type === 'fanwall' ? 150 : 30;
              specHtml = `
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">空冷容量:</span><span style="font-variant-numeric:tabular-nums; color:#22d3ee; font-weight:bold;">${obj.kw || defKw} kW</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">送風型式:</span><span style="color:#e2e8f0;">${obj.c_type || 'downflow'}</span></div>
              `;
            } else if (obj.type === 'ups' || obj.type === 'battery' || obj.type === 'pdu') {
              specHtml = `
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">額定容量:</span><span style="font-variant-numeric:tabular-nums; color:#fbbf24; font-weight:bold;">${obj.kva || 200} kVA</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">備援維持:</span><span style="font-variant-numeric:tabular-nums; color:#e2e8f0;">${obj.backupMin || 15} 分鐘</span></div>
              `;
            } else if (obj.type === 'genset' || obj.type === 'transformer') {
              specHtml = `
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">供電容量:</span><span style="font-variant-numeric:tabular-nums; color:#f97316; font-weight:bold;">${obj.kva || 2000} kVA</span></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#94a3b8;">系統用途:</span><span style="color:#e2e8f0;">應急主備電源</span></div>
              `;
            }

            const hMm = obj.h || OBJ_HEIGHT[obj.type] || 2000;
            const roomTxt = obj.room ? ` · 房: ${obj.room}` : '';
            const floorTxt = obj.floor != null ? `樓層: ${obj.floor}F${roomTxt}` : '';

            card.innerHTML = `
              <div style="display:flex; justify-content:space-between; align-items:center; padding-bottom:6px; border-bottom:1px solid rgba(255,255,255,0.12); margin-bottom:8px;">
                <div style="display:flex; align-items:center; gap:6px; font-weight:bold; font-size:13px;">
                  
                  <span style="color:${meta.color};">${typeLabel}</span>
                  <span style="color:#94a3b8; font-size:11px; font-weight:normal; font-variant-numeric:tabular-nums;">#${obj.label || obj.id}</span>
                </div>
                <span style="padding:2px 6px; border-radius:4px; font-size:10px; font-weight:bold; background:${meta.color}22; color:${meta.color}; border:1px solid ${meta.color}55;">${meta.cat}</span>
              </div>
              <div style="display:flex; flex-direction:column; gap:4px; font-size:12px;">
                ${specHtml}
                <div style="padding-top:6px; margin-top:4px; border-top:1px solid rgba(255,255,255,0.06); font-size:11px; color:#94a3b8; display:flex; justify-content:space-between;">
                  <span>外觀: ${obj.w}×${obj.d}×${hMm} mm</span>
                  <span>${floorTxt}</span>
                </div>
              </div>
            `;

            card.style.display = 'block';
            const cardW = 260, cardH = 150;
            const posX = (e.clientX + cardW + 20 > window.innerWidth) ? (e.clientX - cardW - 16) : (e.clientX + 16);
            const posY = (e.clientY + cardH + 20 > window.innerHeight) ? (e.clientY - cardH - 16) : (e.clientY + 16);
            card.style.left = `${Math.max(10, posX)}px`;
            card.style.top = `${Math.max(10, posY)}px`;
            return;
          }
        }
      }
    }

    _on3DPointerLeave();
  }

  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();

  // ── 動畫渲染迴圈 ──────────────────────────────────
  // FPS 計數：每約 500ms 更新一次顯示，避免每 frame 都寫 DOM（P5-1 驗收用）
  function _updateFps() {
    _fpsFrames++;
    const now = performance.now();
    if (!_fpsLastT) _fpsLastT = now;
    const elapsed = now - _fpsLastT;
    if (elapsed >= 500) {
      _fpsValue = Math.round((_fpsFrames * 1000) / elapsed);
      _fpsFrames = 0;
      _fpsLastT = now;
      const badge = document.getElementById('fps-badge');
      if (badge) {
        badge.textContent = `${_fpsValue} FPS${_useInstancing ? '（實例化模式）' : ''}`;
        badge.style.color = _fpsValue >= 30 ? '#4ade80' : (_fpsValue >= 15 ? '#facc15' : '#f87171');
      }
    }
  }

  function _animate() {
    if (!_renderer || !_animateActive) return;
    _frameId = requestAnimationFrame(_animate);

    _updateFps();

    if (typeof TWEEN !== 'undefined') TWEEN.update();
    _controls.update();
    if (typeof SectionBox3D !== 'undefined') SectionBox3D.updateHandles();

    // 旋轉 Fanwall/Chiller/Drycooler 的風扇（繞 Z 軸 = 面朝外旋轉）
    _fans3d.forEach(fan => {
      fan.rotation.z += 0.15;
    });

    // 伺服器機櫃微動畫
    _racks3d.forEach(r => {
      // 鉸鏈平滑 Lerp 插值
      const targetRot = r.obj.doorOpen ? -Math.PI * 0.65 : 0;
      r.hinge.rotation.y = THREE.MathUtils.lerp(r.hinge.rotation.y, targetRot, 0.12);

      // 隨機閃爍 LED 燈
      r.leds.forEach(led => {
          if (Math.random() > 0.93) led.visible = !led.visible;
        });
    });


    _renderer.render(_scene3, _camera);
  }

  // ── Resize ──
  function _onResize() {
    const container = document.getElementById('three_target');
    if (!container || !_renderer) return;
    const rect = container.getBoundingClientRect();
    const W = Math.floor(rect.width);
    const H = Math.floor(rect.height);
    if (!W || !H) return;
    _camera.aspect = W / H;
    _camera.updateProjectionMatrix();
    _renderer.setSize(W, H);
  }

  // ── 3D 視角按鈕控制 ────────────────────────────────
  function setCamera(view) {
    if (!_camera || !_controls) return;
    const fit = _calcCameraFit();

    const views = {
      overview: { pos: fit.overviewPos, target: fit.overviewTarget },
      front:    { pos: fit.frontPos,    target: fit.frontTarget },
      top:      { pos: fit.topPos,      target: fit.topTarget },
    };
    const v = views[view] || views.overview;

    // 清除舊的 active 樣式
    ['overview', 'front', 'top'].forEach(k => {
      const el = document.getElementById('cam_' + k);
      if (el) el.classList.toggle('active', k === view);
    });

    // 平滑移動相機
    new TWEEN.Tween(_camera.position).to({ x: v.pos[0], y: v.pos[1], z: v.pos[2] }, 1000)
      .easing(TWEEN.Easing.Cubic.Out).start();
    new TWEEN.Tween(_controls.target).to({ x: v.target[0], y: v.target[1], z: v.target[2] }, 1000)
      .easing(TWEEN.Easing.Cubic.Out).start();
  }

  // ── 聚焦指定物件（含多節點管線/橋架與樓層高度偏移） ──
  function focusObjects(ids, immediate = false) {
    if (!_camera || !_controls || !ids || !ids.length) return;
    const idSet = new Set(ids.map(String));
    const targets = (_state.objects || []).filter(o => idSet.has(String(o.id)));
    if (!targets.length) return;

    let xMin = Infinity, xMax = -Infinity;
    let yMin = Infinity, yMax = -Infinity;
    let zMin = Infinity, zMax = -Infinity;

    targets.forEach(o => {
      const flY = _floorYOffset[o.floor ?? 0] ?? 0;
      const elevM = (o.elevation != null) ? (o.elevation / 1000) : ((o.type === 'pipe' || o.type === 'cable_tray') ? 2.4 : 0);

      if ((o.type === 'pipe' || o.type === 'cable_tray') && Array.isArray(o.points) && o.points.length > 0) {
        o.points.forEach(pt => {
          const px = pt.x / 1000, pz = pt.y / 1000;
          xMin = Math.min(xMin, px); xMax = Math.max(xMax, px);
          zMin = Math.min(zMin, pz); zMax = Math.max(zMax, pz);
        });
        const hM = (o.h || 200) / 1000;
        yMin = Math.min(yMin, flY + elevM);
        yMax = Math.max(yMax, flY + elevM + hM);
      } else {
        const x = o.x / 1000, z = o.y / 1000;
        const w = (o.w || 600) / 1000, d = (o.d || 1200) / 1000;
        const h = (o.h || OBJ_HEIGHT[o.type] || 2000) / 1000;
        xMin = Math.min(xMin, x - w / 2); xMax = Math.max(xMax, x + w / 2);
        zMin = Math.min(zMin, z - d / 2); zMax = Math.max(zMax, z + d / 2);
        yMin = Math.min(yMin, flY + elevM); yMax = Math.max(yMax, flY + elevM + h);
      }
    });

    if (!isFinite(xMin)) return;
    const cx = (xMin + xMax) / 2;
    const cy = (yMin + yMax) / 2;
    const cz = (zMin + zMax) / 2;
    const span = Math.sqrt((xMax - xMin) ** 2 + (yMax - yMin) ** 2 + (zMax - zMin) ** 2);
    const dist = Math.max(4.5, Math.min(18, span * 1.25));

    const pos = [cx + dist * 0.65, cy + Math.max(2.2, dist * 0.55), cz + dist * 0.85];
    const tgt = [cx, cy, cz];

    if (immediate) {
      _camera.position.set(pos[0], pos[1], pos[2]);
      _controls.target.set(tgt[0], tgt[1], tgt[2]);
      _camera.lookAt(tgt[0], tgt[1], tgt[2]);
      _controls.update();
    } else {
      new TWEEN.Tween(_camera.position).to({ x: pos[0], y: pos[1], z: pos[2] }, 800)
        .easing(TWEEN.Easing.Cubic.Out).start();
      new TWEEN.Tween(_controls.target).to({ x: tgt[0], y: tgt[1], z: tgt[2] }, 800)
        .easing(TWEEN.Easing.Cubic.Out).start();
    }
  }

  // ── 自訂相機書籤 ×3（P5-4）：存 localStorage，左鍵套用／右鍵儲存目前視角 ──
  function saveCameraBookmark(slot) {
    if (!_camera || !_controls) return;
    const data = {
      pos: [_camera.position.x, _camera.position.y, _camera.position.z],
      target: [_controls.target.x, _controls.target.y, _controls.target.z],
    };
    localStorage.setItem(`dctwin:camBookmark:${slot}`, JSON.stringify(data));
    if (typeof Toast !== 'undefined') Toast.show(`已儲存目前視角到書籤 ${slot}`, 'success');
  }

  function recallCameraBookmark(slot) {
    const raw = localStorage.getItem(`dctwin:camBookmark:${slot}`);
    if (!raw) {
      if (typeof Toast !== 'undefined') Toast.show(`書籤 ${slot} 尚未儲存視角（在按鈕上按右鍵可儲存目前視角）`, 'info');
      return;
    }
    if (!_camera || !_controls) return;
    const data = JSON.parse(raw);
    new TWEEN.Tween(_camera.position).to({ x: data.pos[0], y: data.pos[1], z: data.pos[2] }, 1000)
      .easing(TWEEN.Easing.Cubic.Out).start();
    new TWEEN.Tween(_controls.target).to({ x: data.target[0], y: data.target[1], z: data.target[2] }, 1000)
      .easing(TWEEN.Easing.Cubic.Out).start();
  }


  // ── 天花板層開關（P5-3）：隱藏時只看設備層，顯示時可看到 busduct 等
  // 高架管線槽架抬到天花板夾層（見 _addBusduct3D / _addRoomLayers 的 'ceiling' 標記）
  function toggleCeilingLayer() {
    _ceilingVisible = !_ceilingVisible;
    if (_scene3) {
      _scene3.traverse(o => {
        if (o.userData && o.userData.layer === 'ceiling') o.visible = _ceilingVisible;
      });
    }
    const btn = document.getElementById('btn_ceiling_layer');
    if (btn) btn.classList.toggle('active', _ceilingVisible);
  }


  function stopSim() {
    _animateActive = false;
    if (_frameId) cancelAnimationFrame(_frameId);
    if (_renderer) _renderer.dispose();
  }

  // ── 3D 視圖截圖（P4-4） ────────────────────────────
  function screenshot() {
    if (!_renderer || !_scene3 || !_camera) return;
    if (typeof SectionBox3D !== 'undefined') SectionBox3D.setVisible(false);
    _renderer.render(_scene3, _camera); // 截圖前先強制畫一次最新畫面，暫停中也能拿到正確畫面
    const dataUrl = _renderer.domElement.toDataURL('image/png');
    if (typeof SectionBox3D !== 'undefined') SectionBox3D.setVisible(true);
    _renderer.render(_scene3, _camera);
    const a = document.createElement('a');
    a.href = dataUrl;
    const meta = (typeof ProjectManager !== 'undefined') ? ProjectManager.getCurrentMeta() : null;
    const name = (meta?.name || 'dc-layout').replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_').trim() || 'dc-layout';
    a.download = `${name}-3D-${Date.now()}.png`;
    a.click();
    if (typeof Toast !== 'undefined') Toast.show('3D 視圖截圖已匯出', 'success');
  }

  function setSelectedFloor(val) {
    _selectedFloor = val === 'all' ? 'all' : parseInt(val, 10);
    build();
  }

  function toggleSectionBox() {
    if (typeof SectionBox3D === 'undefined') return false;
    return SectionBox3D.toggle();
  }

  function fitSectionBoxSelection() {
    if (typeof SectionBox3D === 'undefined') return false;
    const ids = (typeof getSelectedIds === 'function') ? getSelectedIds() : [];
    const objs = (_state?.objects || []).filter(o => ids.includes(o.id));
    return SectionBox3D.fitSelection(objs);
  }

  function resetSectionBox() {
    if (typeof SectionBox3D === 'undefined') return;
    SectionBox3D.reset();
  }

  function setVisualMode(mode) {
    _visualMode = mode;
    const isWire = (mode === 'wireframe');
    _meshes.forEach(m => {
      if (m.material) {
        if (Array.isArray(m.material)) m.material.forEach(mat => mat.wireframe = isWire);
        else m.material.wireframe = isWire;
      }
    });
  }

  function dispose() {
    stopSim();
    _on3DPointerLeave();
    if (typeof SectionBox3D !== 'undefined') SectionBox3D.dispose();
    if (_renderer && _renderer.domElement) {
      _renderer.domElement.removeEventListener('pointerdown', _on3DPointerDown);
      _renderer.domElement.removeEventListener('pointerup', _on3DPointerUp);
      _renderer.domElement.removeEventListener('click', _on3DClick);
      _renderer.domElement.removeEventListener('pointermove', _on3DPointerMove);
      _renderer.domElement.removeEventListener('pointerleave', _on3DPointerLeave);
    }
    if (_hoverBoxHelper) {
      _hoverBoxHelper = null;
    }
    if (_scene3) _clearSceneRecursively(_scene3);
    if (_controls && _controls.dispose) {
      _controls.dispose();
      _controls = null;
    }
    _camera = null;
    if (_renderer) {
      _renderer.dispose();
      _renderer = null;
    }
  }


  let _showPedestals = true;
  function getShowPedestals() { return _showPedestals; }
  function setShowPedestals(v) {
    _showPedestals = !!v;
    if (_scene3 && _state) build();
  }

  function _addRaisedFloor3D(obj, floorOffsetM) {
    if (!(obj.heightMm > 0)) return;
    const hM = obj.heightMm / 1000;
    const thickM = (obj.thicknessMm && obj.thicknessMm > 0) ? (obj.thicknessMm / 1000) : 0.04;
    const wM = Math.max((obj.w || 1000) / 1000, 0.1);
    const dM = Math.max((obj.d || 1000) / 1000, 0.1);
    const xM = obj.x / 1000, zM = obj.y / 1000;

    const grp = new THREE.Group();
    grp.position.set(xM, floorOffsetM, zM);
    if (obj.rot) grp.rotation.y = -obj.rot * Math.PI / 180;
    grp.userData = { layer: 'room', objId: obj.id, originY: floorOffsetM };

    // 半透明高架地板面板（頂面位於 heightMm）
    const plateGeo = new THREE.BoxGeometry(wM, thickM, dM);
    const plateMat = new THREE.MeshStandardMaterial({
      color: 0x0e7490, roughness: 0.4, metalness: 0.2,
      transparent: true, opacity: 0.42, side: THREE.DoubleSide
    });
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.set(0, Math.max(thickM / 2, hM - thickM / 2), 0);
    plate.userData = { objId: obj.id };
    grp.add(plate);

    // 外框線
    const edge = new THREE.LineSegments(
      new THREE.EdgesGeometry(plateGeo),
      new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.7 })
    );
    edge.position.copy(plate.position);
    grp.add(edge);

    // 示意基座（Pedestals，上限 400 支以免大廳效能下降）
    if (_showPedestals && hM > thickM + 0.02) {
      const gridM = (obj.gridMm && obj.gridMm > 0) ? (obj.gridMm / 1000) : 0.6;
      const pedH = hM - thickM;
      const nx = Math.max(1, Math.floor(wM / gridM));
      const nz = Math.max(1, Math.floor(dM / gridM));
      const stepX = Math.max(1, Math.ceil(nx / 20)) * gridM;
      const stepZ = Math.max(1, Math.ceil(nz / 20)) * gridM;
      const pts = [];
      for (let px = -wM / 2 + stepX / 2; px <= wM / 2 - 0.05; px += stepX) {
        for (let pz = -dM / 2 + stepZ / 2; pz <= dM / 2 - 0.05; pz += stepZ) {
          pts.push([px, pz]);
          if (pts.length >= 400) break;
        }
        if (pts.length >= 400) break;
      }
      if (pts.length) {
        const pedGeo = new THREE.CylinderGeometry(0.018, 0.022, pedH, 6);
        const pedMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.4 });
        const inst = new THREE.InstancedMesh(pedGeo, pedMat, pts.length);
        const dm = new THREE.Object3D();
        pts.forEach(([px, pz], idx) => {
          dm.position.set(px, pedH / 2, pz);
          dm.updateMatrix();
          inst.setMatrixAt(idx, dm.matrix);
        });
        grp.add(inst);
      }
    }

    _scene3.add(grp);
    _meshes.push(grp);
  }

  function _addPerfTile3D(obj, floorOffsetM) {
    const rf = (typeof getRaisedFloorAt === 'function') ? getRaisedFloorAt(obj, _state.objects) : null;
    const hM = (rf && rf.heightMm > 0) ? (rf.heightMm / 1000) : 0.02;
    const wM = Math.max((obj.w || 600) / 1000, 0.1);
    const dM = Math.max((obj.d || 600) / 1000, 0.1);
    const geo = new THREE.BoxGeometry(wM, 0.025, dM);
    const mat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.4, transparent: true, opacity: 0.85 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(obj.x / 1000, floorOffsetM + hM + 0.002, obj.y / 1000);
    if (obj.rot) mesh.rotation.y = -obj.rot * Math.PI / 180;
    mesh.userData = { layer: 'room', objId: obj.id, originY: mesh.position.y };
    _scene3.add(mesh);
    _meshes.push(mesh);
  }

  function _addRampOrStep3D(obj, floorOffsetM) {
    const rf = (typeof getRaisedFloorAt === 'function') ? getRaisedFloorAt(obj, _state.objects) : null;
    const hMm = (obj.heightMm > 0) ? obj.heightMm : (rf && rf.heightMm > 0 ? rf.heightMm : 0);
    if (!(hMm > 0)) return;
    const hM = hMm / 1000;
    const wM = Math.max((obj.w || 1200) / 1000, 0.1);
    const dM = Math.max((obj.d || 1200) / 1000, 0.1);
    const grp = new THREE.Group();
    grp.position.set(obj.x / 1000, floorOffsetM, obj.y / 1000);
    if (obj.rot) grp.rotation.y = -obj.rot * Math.PI / 180;
    grp.userData = { layer: 'room', objId: obj.id, originY: floorOffsetM };
    const mat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6, metalness: 0.3 });
    if (obj.type === 'step') {
      const n = Math.max(2, Math.min(20, obj.stepsCount || 3));
      for (let i = 0; i < n; i++) {
        const sh = (hM * (i + 1)) / n;
        const sd = dM / n;
        const m = new THREE.Mesh(new THREE.BoxGeometry(wM, sh, sd), mat);
        m.position.set(0, sh / 2, dM / 2 - sd * (i + 0.5));
        m.userData = { objId: obj.id };
        grp.add(m);
      }
    } else {
      // 坡道：三角柱（-z 為高端、+z 為低端）
      const shape = new THREE.Shape();
      shape.moveTo(-dM / 2, 0);
      shape.lineTo(dM / 2, 0);
      shape.lineTo(-dM / 2, hM);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: wM, bevelEnabled: false });
      geo.rotateY(Math.PI / 2);
      geo.translate(-wM / 2, 0, 0);
      const m = new THREE.Mesh(geo, mat);
      m.userData = { objId: obj.id };
      grp.add(m);
    }
    _scene3.add(grp);
    _meshes.push(grp);
  }

  function pauseAnimation() {
    _animateActive = false;
    if (_frameId) {
      cancelAnimationFrame(_frameId);
      _frameId = null;
    }
  }

  function resumeAnimation() {
    if (!_animateActive && _renderer && _scene3) {
      _animateActive = true;
      _animate();
    }
  }

  return {
    init, build, setCamera, resetCamera: () => setCamera('overview'), focusObjects, stopSim, screenshot,
    toggleCeilingLayer, cycleLabelMode, saveCameraBookmark, recallCameraBookmark, setSelectedFloor,
    toggleMeasure, clearMeasures, setMeasureRef, isMeasureActive: () => _measure3DActive,
    getMeasureMode: () => _measureMode, getMeasureRef: () => _measureRefMode,
    toggleSectionBox, fitSectionBoxSelection, resetSectionBox, setVisualMode, dispose,
    selectForElev, adjustSelectedElev, adjustSelectedXY, clearElevSelection,
    pauseAnimation, resumeAnimation, getShowPedestals, setShowPedestals,
    getCamera: () => _camera, getControls: () => _controls, getScene: () => _scene3,
  };

})();
