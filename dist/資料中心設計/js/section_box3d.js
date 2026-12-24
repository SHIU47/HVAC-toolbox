// ── 3D 剖面框（V1.6）：材質層級局部剖切 + 六面線框／把手 ────────────────
const SectionBox3D = (() => {
  const MIN_GAP = 0.1;   // 每一軸對面最小間距 (m)
  const SNAP_STEP = 0.05; // 拖曳吸附步距 (m)

  let _scene = null;
  let _camera = null;
  let _renderer = null;
  let _controls = null;
  let _dom = null;

  let _enabled = false;
  let _hasBox = false;
  const _box = new THREE.Box3(new THREE.Vector3(-5, 0, -5), new THREE.Vector3(5, 5, 5));
  const _defaultBox = _box.clone();

  // 6 個剖切平面，法向朝內（+X, -X, +Y, -Y, +Z, -Z）
  const _planes = [
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), 5),  // 0: max.x
    new THREE.Plane(new THREE.Vector3(1, 0, 0), 5),   // 1: min.x
    new THREE.Plane(new THREE.Vector3(0, -1, 0), 5),  // 2: max.y
    new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),   // 3: min.y
    new THREE.Plane(new THREE.Vector3(0, 0, -1), 5),  // 4: max.z
    new THREE.Plane(new THREE.Vector3(0, 0, 1), 5),   // 5: min.z
  ];

  let _group = null;
  let _wireMesh = null;
  let _handles = [];    // 6 個箭頭視覺群組
  let _hitTargets = []; // 6 個較大隱形點選體

  // 拖曳與懸停狀態
  const _raycaster = new THREE.Raycaster();
  const _mouse = new THREE.Vector2();
  const _dragPlane = new THREE.Plane();
  const _dragStartHit = new THREE.Vector3();
  const _dragNormal = new THREE.Vector3();
  let _dragFace = -1;
  let _dragAxisSign = 1;
  let _dragStartVal = 0;
  let _hoverFace = -1;
  let _justDragged = false;
  let _boundDom = null;
  let _onChange = null;

  const FACE_NORMALS = [
    new THREE.Vector3(1, 0, 0),   // 0: +X
    new THREE.Vector3(-1, 0, 0),  // 1: -X
    new THREE.Vector3(0, 1, 0),   // 2: +Y
    new THREE.Vector3(0, -1, 0),  // 3: -Y
    new THREE.Vector3(0, 0, 1),   // 4: +Z
    new THREE.Vector3(0, 0, -1),  // 5: -Z
  ];
  const FACE_SIGNS = [1, -1, 1, -1, 1, -1];
  const COLOR_BASE = 0x3994bc;   // style.css --accent
  const COLOR_HOVER = 0x67b7dc;
  const COLOR_ACTIVE = 0xfbbf24;

  function _getFaceVal(idx) {
    switch (idx) {
      case 0: return _box.max.x;
      case 1: return _box.min.x;
      case 2: return _box.max.y;
      case 3: return _box.min.y;
      case 4: return _box.max.z;
      case 5: return _box.min.z;
      default: return 0;
    }
  }

  function _getHandlePos(idx, out) {
    const c = _box.getCenter(out || new THREE.Vector3());
    switch (idx) {
      case 0: c.x = _box.max.x; break;
      case 1: c.x = _box.min.x; break;
      case 2: c.y = _box.max.y; break;
      case 3: c.y = _box.min.y; break;
      case 4: c.z = _box.max.z; break;
      case 5: c.z = _box.min.z; break;
    }
    return c;
  }

  function _syncPlanes() {
    _planes[0].constant = _box.max.x;
    _planes[1].constant = -_box.min.x;
    _planes[2].constant = _box.max.y;
    _planes[3].constant = -_box.min.y;
    _planes[4].constant = _box.max.z;
    _planes[5].constant = -_box.min.z;
  }

  function _buildArrowGeo() {
    const shape = new THREE.Shape();
    shape.moveTo(-0.045, 0.02);
    shape.lineTo(0.045, 0.02);
    shape.lineTo(0.045, 0.24);
    shape.lineTo(0.17, 0.24);
    shape.lineTo(0, 0.52);
    shape.lineTo(-0.17, 0.24);
    shape.lineTo(-0.045, 0.24);
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
  }

  function _ensureGroup() {
    if (!_scene) return null;
    if (_group && (_group.children.length === 0 || !_wireMesh || !_handles.length || _handles.some(h => h.parent !== _group))) {
      _group = null;
      _wireMesh = null;
      _handles = [];
      _hitTargets = [];
    }
    if (!_group) {
      _group = new THREE.Group();
      _group.name = '__section_box_3d';
      _group.userData.noClip = true;

      const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
      const mat = new THREE.LineBasicMaterial({ color: COLOR_BASE, depthTest: true, transparent: true, opacity: 0.9 });
      _wireMesh = new THREE.LineSegments(geo, mat);
      _wireMesh.userData.noClip = true;
      _wireMesh.renderOrder = 900;
      _group.add(_wireMesh);

      const arrowGeo = _buildArrowGeo();
      const hitGeo = new THREE.SphereGeometry(0.45, 10, 8);
      const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, depthTest: false });
      _handles = [];
      _hitTargets = [];
      for (let i = 0; i < 6; i++) {
        const hg = new THREE.Group();
        hg.userData = { noClip: true, sectionFace: i };

        const aMat = new THREE.MeshBasicMaterial({
          color: COLOR_BASE,
          side: THREE.DoubleSide,
          depthTest: false,
          depthWrite: false,
          transparent: true,
          opacity: 0.95,
        });
        const arrow = new THREE.Mesh(arrowGeo, aMat);
        arrow.userData = { noClip: true, sectionFace: i };
        arrow.renderOrder = 950;
        hg.add(arrow);

        const hitMesh = new THREE.Mesh(hitGeo, hitMat);
        hitMesh.position.set(0, 0.26, 0);
        hitMesh.userData = { noClip: true, sectionFace: i };
        hitMesh.renderOrder = 949;
        hg.add(hitMesh);

        hg.userData.arrowMat = aMat;
        _group.add(hg);
        _handles.push(hg);
        _hitTargets.push(hitMesh);
      }
    }
    if (_group.parent !== _scene) _scene.add(_group);
    return _group;
  }

  function updateHandles() {
    if (!_enabled || !_camera || !_handles.length) return;
    const tmp = new THREE.Vector3();
    const toCam = new THREE.Vector3();
    const xAxis = new THREE.Vector3();
    const yAxis = new THREE.Vector3();
    const zAxis = new THREE.Vector3();
    const rotMat = new THREE.Matrix4();
    for (let i = 0; i < 6; i++) {
      const hg = _handles[i];
      _getHandlePos(i, tmp);
      hg.position.copy(tmp);

      // 繞面法向 (yAxis) 旋轉，使三角形平面 (zAxis) 盡量朝向相機
      yAxis.copy(FACE_NORMALS[i]);
      toCam.copy(_camera.position).sub(tmp);
      if (toCam.lengthSq() > 1e-8) toCam.normalize();
      zAxis.copy(toCam).addScaledVector(yAxis, -toCam.dot(yAxis));
      if (zAxis.lengthSq() < 1e-6) {
        zAxis.set(0, 0, 1);
        if (Math.abs(zAxis.dot(yAxis)) > 0.9) zAxis.set(1, 0, 0);
        zAxis.addScaledVector(yAxis, -zAxis.dot(yAxis));
      }
      zAxis.normalize();
      xAxis.crossVectors(yAxis, zAxis).normalize();
      rotMat.makeBasis(xAxis, yAxis, zAxis);
      hg.quaternion.setFromRotationMatrix(rotMat);

      const dist = _camera.position.distanceTo(tmp);
      const s = Math.max(0.15, dist * 0.062);
      hg.scale.setScalar(s);
      if (hg.userData.arrowMat) {
        hg.userData.arrowMat.color.setHex(_dragFace === i ? COLOR_ACTIVE : (_hoverFace === i ? COLOR_HOVER : COLOR_BASE));
      }
    }
  }

  function _syncVisuals() {
    _syncPlanes();
    if (!_group || !_wireMesh) return;
    _group.visible = _enabled;
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    _box.getSize(size);
    _box.getCenter(center);
    _wireMesh.position.copy(center);
    _wireMesh.scale.set(
      Math.max(size.x, 0.01),
      Math.max(size.y, 0.01),
      Math.max(size.z, 0.01)
    );
    updateHandles();
    if (typeof _onChange === 'function') _onChange();
  }

  function _setMouseFromEvent(e) {
    if (!_dom) return false;
    const rect = _dom.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    return true;
  }

  function _pickHandle(e) {
    if (!_enabled || !_camera || !_hitTargets.length || !_setMouseFromEvent(e)) return -1;
    _raycaster.setFromCamera(_mouse, _camera);
    const hits = _raycaster.intersectObjects(_hitTargets, false);
    if (!hits.length) return -1;
    const f = hits[0].object.userData.sectionFace;
    return Number.isInteger(f) ? f : -1;
  }

  function _onPointerDown(e) {
    if (e.button !== 0 || !_enabled || !_camera) return;
    const face = _pickHandle(e);
    if (face < 0) return;

    e.stopImmediatePropagation();
    e.preventDefault();

    _dragFace = face;
    _dragAxisSign = FACE_SIGNS[face];
    _dragStartVal = _getFaceVal(face);
    _dragNormal.copy(FACE_NORMALS[face]);

    const hPos = _getHandlePos(face, new THREE.Vector3());
    const toCam = _camera.position.clone().sub(hPos).normalize();
    const pNorm = toCam.sub(_dragNormal.clone().multiplyScalar(toCam.dot(_dragNormal)));
    if (pNorm.lengthSq() < 1e-6) {
      pNorm.set(0, 1, 0);
      if (Math.abs(pNorm.dot(_dragNormal)) > 0.9) pNorm.set(1, 0, 0);
      pNorm.sub(_dragNormal.clone().multiplyScalar(pNorm.dot(_dragNormal)));
    }
    pNorm.normalize();
    _dragPlane.setFromNormalAndCoplanarPoint(pNorm, hPos);

    _setMouseFromEvent(e);
    _raycaster.setFromCamera(_mouse, _camera);
    if (!_raycaster.ray.intersectPlane(_dragPlane, _dragStartHit)) {
      _dragStartHit.copy(hPos);
    }

    if (_controls) _controls.enabled = false;
    if (_dom) _dom.style.cursor = 'grabbing';
    updateHandles();
    if (typeof _onChange === 'function') _onChange();
  }

  function _onPointerMove(e) {
    if (_dragFace >= 0) {
      if (!_setMouseFromEvent(e) || !_camera) return;
      _raycaster.setFromCamera(_mouse, _camera);
      const hit = new THREE.Vector3();
      if (_raycaster.ray.intersectPlane(_dragPlane, hit)) {
        const delta = hit.sub(_dragStartHit).dot(_dragNormal);
        const rawVal = _dragStartVal + delta * _dragAxisSign;
        const snapped = Math.round(rawVal / SNAP_STEP) * SNAP_STEP;
        setFace(_dragFace, snapped);
      }
      return;
    }
    if (!_enabled) {
      if (_hoverFace !== -1) {
        _hoverFace = -1;
        if (_dom) _dom.style.cursor = '';
      }
      return;
    }
    const face = _pickHandle(e);
    if (face !== _hoverFace) {
      _hoverFace = face;
      if (_dom) _dom.style.cursor = face >= 0 ? 'grab' : '';
      updateHandles();
    }
  }

  function _onPointerUp() {
    if (_dragFace < 0) return;
    _dragFace = -1;
    _justDragged = true;
    setTimeout(() => { _justDragged = false; }, 0);
    if (_controls) _controls.enabled = true;
    if (_dom) _dom.style.cursor = _hoverFace >= 0 ? 'grab' : '';
    updateHandles();
    if (typeof _onChange === 'function') _onChange();
  }

  function _unbindEvents() {
    if (_boundDom) {
      _boundDom.removeEventListener('pointerdown', _onPointerDown, true);
      _boundDom = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', _onPointerMove);
      window.removeEventListener('pointerup', _onPointerUp);
    }
  }

  function _bindEvents() {
    if (!_dom || _boundDom === _dom) return;
    _unbindEvents();
    _boundDom = _dom;
    _boundDom.addEventListener('pointerdown', _onPointerDown, true);
    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', _onPointerMove);
      window.addEventListener('pointerup', _onPointerUp);
    }
  }

  function _syncUI() {
    if (typeof document === 'undefined') return;
    const btn = document.getElementById('btn_section_box');
    if (btn) btn.classList.toggle('active', _enabled);
    const bar = document.getElementById('statusbar-3d');
    if (bar) {
      const span = bar.querySelector('span');
      if (span) {
        const base = '左鍵旋轉 · 滾輪縮放 · 右鍵平移 · 點擊機櫃開關前門';
        span.textContent = _enabled ? `${base} · 拖曳框上的把手可切開模型` : base;
      }
    }
  }

  function _isModelNode(node) {
    let cur = node;
    while (cur) {
      if (cur.userData && (cur.userData.noClip || cur.userData.isFloor || cur.userData.isSitePad || cur.userData.isFloorPlate)) return false;
      if (cur.name === 'web-ifc-bim-model' || cur.name === 'web-ifc-ceiling' || cur.name === 'ifc-pipe-overlay') return true;
      if (cur.userData && (cur.userData.objId != null || cur.userData.isEquipInstanced)) return true;
      cur = cur.parent;
    }
    return false;
  }

  function _computeModelBox(objects) {
    const box = new THREE.Box3();
    if (_scene) {
      _scene.updateMatrixWorld(true);
      _scene.traverse(node => {
        if (!node || !node.visible) return;
        if (node.isMesh && node.geometry && _isModelNode(node)) {
          if (node.isInstancedMesh) {
            const count = node.count || 0;
            if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
            const gb = node.geometry.boundingBox;
            if (gb && count > 0) {
              const m = new THREE.Matrix4();
              const b2 = new THREE.Box3();
              for (let i = 0; i < count; i++) {
                node.getMatrixAt(i, m);
                b2.copy(gb).applyMatrix4(m).applyMatrix4(node.matrixWorld);
                box.union(b2);
              }
            }
          } else {
            box.expandByObject(node);
          }
        }
      });
    }
    if (box.isEmpty() && Array.isArray(objects) && objects.length > 0) {
      objects.forEach(o => {
        const x = (o.x || 0) / 1000, z = (o.y || 0) / 1000;
        const w = (o.w || 1000) / 2000, d = (o.d || 1000) / 2000;
        const y0 = (o.elevation || 0) / 1000;
        const h = (o.h || 2000) / 1000;
        box.expandByPoint(new THREE.Vector3(x - w, y0, z - d));
        box.expandByPoint(new THREE.Vector3(x + w, y0 + h, z + d));
      });
    }
    if (box.isEmpty()) {
      box.set(new THREE.Vector3(0, 0, 0), new THREE.Vector3(10, 4, 10));
    }
    box.expandByScalar(0.2);
    return box;
  }

  function attach(scene, camera, renderer, controls, domElement) {
    _scene = scene;
    _camera = camera;
    _renderer = renderer;
    _controls = controls;
    _dom = domElement;
    if (_renderer) _renderer.localClippingEnabled = _enabled;
    _ensureGroup();
    _bindEvents();
    _syncVisuals();
    _syncUI();
  }

  function applyTo(root) {
    const target = root || _scene;
    if (!target) return;
    if (_renderer) _renderer.localClippingEnabled = _enabled;
    const seen = new Set();
    const planes = _enabled ? _planes : null;
    const visitMat = m => {
      if (!m || seen.has(m)) return;
      seen.add(m);
      m.clippingPlanes = planes;
      m.needsUpdate = true;
    };
    const walk = node => {
      if (!node) return;
      if (node.userData && node.userData.noClip) return;
      if (node.material) {
        if (Array.isArray(node.material)) node.material.forEach(visitMat);
        else visitMat(node.material);
      }
      if (node.children) {
        for (let i = 0; i < node.children.length; i++) walk(node.children[i]);
      }
    };
    walk(target);
  }

  function fitAll(objects) {
    const b = _computeModelBox(objects);
    _defaultBox.copy(b);
    _box.copy(b);
    _hasBox = true;
    _syncVisuals();
  }

  function fitSelection(objects) {
    if (!Array.isArray(objects) || objects.length === 0) {
      if (typeof Toast !== 'undefined') Toast.show('請先在 2D 或 3D 選取設備', 'info');
      return false;
    }
    const b = new THREE.Box3();
    objects.forEach(o => {
      const x = (o.x || 0) / 1000, z = (o.y || 0) / 1000;
      const w = Math.max((o.w || 600) / 2000, 0.1);
      const d = Math.max((o.d || 600) / 2000, 0.1);
      const y0 = (o.elevation || 0) / 1000;
      const h = Math.max((o.h || 2000) / 1000, 0.2);
      b.expandByPoint(new THREE.Vector3(x - w, y0, z - d));
      b.expandByPoint(new THREE.Vector3(x + w, y0 + h, z + d));
    });
    if (b.isEmpty()) return false;
    b.expandByScalar(0.3);
    _box.copy(b);
    _hasBox = true;
    if (!_enabled) _enabled = true;
    _ensureGroup();
    _syncVisuals();
    applyTo(_scene);
    _syncUI();
    return true;
  }

  function reset() {
    fitAll();
  }

  function resetForNewProject() {
    _enabled = false;
    _hasBox = false;
    _dragFace = -1;
    _hoverFace = -1;
    _justDragged = false;
    if (_controls) _controls.enabled = true;
    if (_renderer) _renderer.localClippingEnabled = false;
    if (_scene) applyTo(_scene);
    _syncVisuals();
    _syncUI();
  }

  function setEnabled(on) {
    _enabled = !!on;
    if (_enabled && !_hasBox) fitAll();
    _ensureGroup();
    _syncVisuals();
    applyTo(_scene);
    _syncUI();
  }

  function toggle() {
    setEnabled(!_enabled);
    return _enabled;
  }

  function setFace(faceIndex, value) {
    const v = Number(value);
    if (!Number.isFinite(v)) return;
    switch (faceIndex) {
      case 0: _box.max.x = Math.max(_box.min.x + MIN_GAP, v); break;
      case 1: _box.min.x = Math.min(_box.max.x - MIN_GAP, v); break;
      case 2: _box.max.y = Math.max(_box.min.y + MIN_GAP, v); break;
      case 3: _box.min.y = Math.min(_box.max.y - MIN_GAP, v); break;
      case 4: _box.max.z = Math.max(_box.min.z + MIN_GAP, v); break;
      case 5: _box.min.z = Math.min(_box.max.z - MIN_GAP, v); break;
    }
    _syncVisuals();
  }

  function contains(point) {
    if (!_enabled || !point) return true;
    return _box.containsPoint(point);
  }

  function setVisible(visible) {
    if (_group) _group.visible = _enabled && !!visible;
  }

  function dispose() {
    _unbindEvents();
    if (_group && _scene) _scene.remove(_group);
    if (_wireMesh) {
      if (_wireMesh.geometry) _wireMesh.geometry.dispose();
      if (_wireMesh.material) _wireMesh.material.dispose();
    }
    if (_handles.length) {
      _handles.forEach(hg => {
        hg.children.forEach(ch => ch.geometry?.dispose());
        hg.userData.arrowMat?.dispose();
      });
      if (_hitTargets[0]?.material) _hitTargets[0].material.dispose();
      _handles = [];
      _hitTargets = [];
    }
    _group = null;
    _wireMesh = null;
    _scene = null;
    _camera = null;
    _renderer = null;
    _controls = null;
    _dom = null;
    _dragFace = -1;
    _hoverFace = -1;
    _justDragged = false;
    _enabled = false;
    _hasBox = false;
    _syncUI();
  }

  return {
    attach,
    applyTo,
    fitAll,
    fitSelection,
    reset,
    resetForNewProject,
    toggle,
    setEnabled,
    setFace,
    updateHandles,
    contains,
    setVisible,
    dispose,
    setOnChange: cb => { _onChange = typeof cb === 'function' ? cb : null; },
    isEnabled: () => _enabled,
    isDragging: () => _dragFace >= 0,
    isHovered: () => _hoverFace >= 0,
    wasJustDragged: () => _justDragged,
    hasBox: () => _hasBox,
    getBox: () => _box.clone(),
    getPlanes: () => _planes,
    MIN_GAP,
    SNAP_STEP,
  };
})();
