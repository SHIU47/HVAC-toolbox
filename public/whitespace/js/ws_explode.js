// 爆炸拆解：以熱通道為中心往四周（±X、±Z）擴散。
// 所有構件共用同一組「位置 → 位移」對照，機櫃/分支軟管/主管/線架外移後仍互相對位；房間同步外擴，貼牆設備與穿牆管不脫離牆面
Object.assign(DTC, {
  EXPLODE: {
    kx: 0.35, dz: 1.8,                                             // 機櫃 X 向等比散開率 / 兩列各自外移量 (m)
    room: 2.0,                                                     // 牆面、CDU、風牆、立柱外移量 (m)
    fiber: [1.7, 2.3], copper: [2.0, 2.6],                         // 光纖環、銅纜環四邊外移量 [x, z] (m)
    tray: 1.3, trayUp: 1.1, trayOut: [1.25, 0.35],                 // 櫃頂板抬升 / 頂層托盤抬升 / 托盤往機櫃正面抽出量 [最下層, 最上層]
    tcs: 0.5, fiberTray: 0.7, copperTray: 1.1, powerTray: 1.6,     // 各層抬升 (m)；引下線底端須高於櫃頂板
    ms: 2200, seq: { lift: [0, 0.45], spread: [0.12, 0.75], open: [0.5, 1] },   // 路徑順序：上空各層抬升 → 往四周散開 → 設備內部拆開
  },

  // 奇對稱分段線性對照：knots = [[座標, 位移], …]，最後一點之外維持等量位移
  _warp(knots) {
    const k = [[0, 0], ...knots];
    return v => {
      const a = Math.abs(v); let d = k[k.length - 1][1];
      for (let i = 1; i < k.length; i++) if (a < k[i][0]) { const [x0, d0] = k[i - 1], [x1, d1] = k[i]; d = d0 + (d1 - d0) * (a - x0) / (x1 - x0); break; }
      return Math.sign(v) * d;
    };
  },

  _initSpreadExplode() {
    const E = this.EXPLODE, L = this.VR_LAYOUT, V3 = THREE.Vector3, m = new THREE.Matrix4(), b = new THREE.Box3();
    const lin = (x, d) => this._warp([[x, d]]), rowZ = this._warp([[0.05, E.dz]]);
    const powX = this._warp([[20, 20 * E.kx]]), F = L.fiber, C = L.copper, R = L.room;
    // TCS 主管：每櫃正上方 ±0.24 m 等量位移（分支座、閥件不變形），伸長量只落在櫃與櫃之間
    const tcsX = this._warp([...L.rack.xs.filter(x => x > 0).flatMap(x => [[x - 0.24, x * E.kx], [x + 0.24, x * E.kx]]), [4.3, E.room]]);
    const roomX = lin(R.ceilW / 2 - 2, E.room), roomZ = lin(R.ceilD / 2 - 1.5, E.room);
    const rigid = [], warps = [], verts = [];
    this.scene.updateMatrixWorld(true);

    const move = (o, dx, dz, y = 0, seq = 'spread') => rigid.push({ o, orig: o.position.clone(), d: new V3(dx, 0, dz), y, seq });
    const centre = o => b.setFromObject(o).getCenter(new V3());
    // 單一構件（以 orig 矩陣擺放的幾何）：短件平移、長件把兩端各自移到新位置（伸長），接點因此不分離
    const part = (geo, orig, fx, fz) => {
      if (!geo.boundingBox) geo.computeBoundingBox();
      b.copy(geo.boundingBox).applyMatrix4(orig);
      const ax = (lo, hi, f) => { if (hi - lo <= 0.35) return [0, f((lo + hi) / 2)]; const k = (f(hi) - f(lo)) / (hi - lo); return [k, f(lo) - k * lo]; };   // x' = x + p·(k·x + c)
      return { orig, x: ax(b.min.x, b.max.x, fx), z: ax(b.min.z, b.max.z, fz) };
    };
    const visit = (o, fx, fz, seq = 'spread') => {
      if (o.userData.spreadUnit) { const c = centre(o); return move(o, fx(c.x), fz(c.z), 0, seq); }
      if (o.isInstancedMesh) {
        const parts = []; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); parts.push(part(o.geometry, m.clone(), fx, fz)); }
        o.frustumCulled = false; warps.push({ o, parts, seq });
      } else if (o.isMesh) { o.updateMatrix(); o.matrixAutoUpdate = false; warps.push({ o, parts: [part(o.geometry, o.matrix.clone(), fx, fz)], seq }); }
      else o.children.forEach(c => visit(c, fx, fz, seq));
    };
    // 合併網格（連續管、連續網籃）逐頂點外移
    const bend = (o, fx, fz) => {
      const P = o.geometry.attributes.position, d = new Float32Array(P.count * 3);
      for (let i = 0; i < P.count; i++) { d[i * 3] = fx(P.getX(i)); d[i * 3 + 2] = fz(P.getZ(i)); }
      P.usage = THREE.DynamicDrawUsage; o.frustumCulled = false; verts.push({ P, orig: P.array.slice(), d });
    };

    // 櫃頂下線：上端跟線架走、下端跟機櫃走（含高度，避免穿進抬升後的頂板），中間線性內插
    const drop = (o, fx, fz, layerUp) => {
      const P = o.geometry.attributes.position, d = new Float32Array(P.count * 3), h0 = L.rack.h, H = o.userData.drop - h0;
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), z = P.getZ(i), t = Math.min(1, Math.max(0, (P.getY(i) - h0) / H)), rx = L.rack.xs.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
        d[i * 3] = rx * E.kx * (1 - t) + fx(x) * t; d[i * 3 + 1] = (E.tray + 0.05 - layerUp) * (1 - t); d[i * 3 + 2] = Math.sign(z) * E.dz * (1 - t) + fz(z) * t;
      }
      P.usage = THREE.DynamicDrawUsage; o.frustumCulled = false; verts.push({ P, orig: P.array.slice(), d });
    };
    const loops = (n, fx, fz) => this.layers[n].children.forEach(o => (o.userData.drop ? drop(o, fx, fz, E[n]) : bend(o, fx, fz)));
    // 上空線架：兩道環各往四邊擴大，電力線架/匯流排/引下線跟著機櫃走
    loops('fiberTray', lin(F.ringXHalf - 0.32, E.fiber[0]), lin(F.ringZHalf - 0.32, E.fiber[1]));
    loops('copperTray', lin(F.ringXHalf - 0.45, E.copper[0]), lin(C.trayZ - 0.45, E.copper[1]));
    visit(this.layers.powerTray, powX, rowZ);
    // TCS：主管逐頂點、軟管隨機櫃、一次側立管隨 CDU；落地耐震架留在中央
    this.layers.tcs.children.forEach(o => {
      if (!o.userData.spreadUnit) return;
      const s = b.setFromObject(o).getSize(new V3()).x, c = b.getCenter(new V3()), z = Math.sign(c.z) * E.dz;
      if (s < 5) return move(o, c.x < -4.3 ? -E.room : o.position.x * E.kx, z, E.tcs);
      move(o, 0, z, E.tcs);
      o.children.forEach(q => { if (q.geometry.type === 'PlaneGeometry') move(q, tcsX(q.position.x), 0); else bend(q, tcsX, () => 0); });
    });
    // 機櫃、CDU、風牆
    this.scene.children.forEach(o => {
      const n = o.userData && o.userData.name; if (typeof n !== 'string') return;
      if (/^Rack-/.test(n)) move(o, o.position.x * E.kx, Math.sign(o.position.z) * E.dz); else if (/^CDU-/.test(n)) move(o, -E.room, Math.sign(o.position.z) * E.dz);
    });
    this.layers.fanwall.children.forEach(o => { const z = centre(o).z; move(o, E.room, Math.abs(z) > 0.05 ? Math.sign(z) * E.room : 0); });
    // 房間外殼
    this.roomWalls.forEach((w, i) => move(w, i < 2 ? 0 : Math.sign(w.position.x) * E.room, i < 2 ? Math.sign(w.position.z) * E.room : 0));
    this.envColumns.forEach(c => move(c, Math.sign(c.position.x) * E.room, Math.sign(c.position.z) * E.room));
    this.ceilingGroup.children.forEach(o => visit(o, roomX, roomZ));
    const M = this.materials, tiles = [];
    this.scene.children.forEach(o => {
      if (!o.isMesh || (o.material !== M.wsFloor && o.material !== M.wsDark)) return;
      visit(o, roomX, roomZ); if (o.material.map) tiles.push({ t: o.material.map, r: o.material.map.repeat.clone() });
    });
    const lods = []; this.scene.traverse(o => { if (o.isLOD) lods.push({ o, d: o.levels.map(l => l.distance) }); });
    this._spreadData = { rigid, warps, verts, tiles, lods };
  },

  updateExplodedView() {
    const p = this.explodeProgress.val, E = this.EXPLODE, R = this.VR_LAYOUT.room;
    if (!this._spreadData) this._initSpreadExplode();
    const D = this._spreadData, t = new THREE.Matrix4(), m = new THREE.Matrix4(), q = {};
    Object.entries(E.seq).forEach(([k, [a, b]]) => { const s = Math.min(1, Math.max(0, (p - a) / (b - a))); q[k] = s * s * (3 - 2 * s); });

    // 1. 往四周散開
    D.rigid.forEach(u => { const s = q[u.seq]; u.o.position.set(u.orig.x + u.d.x * s, u.orig.y + u.y * q.lift, u.orig.z + u.d.z * s); });
    D.warps.forEach(u => {
      const s = q[u.seq];
      u.parts.forEach((a, i) => {
        t.set(1 + a.x[0] * s, 0, 0, a.x[1] * s, 0, 1, 0, 0, 0, 0, 1 + a.z[0] * s, a.z[1] * s, 0, 0, 0, 1);
        if (u.o.isInstancedMesh) u.o.setMatrixAt(i, m.multiplyMatrices(t, a.orig)); else { u.o.matrix.multiplyMatrices(t, a.orig); u.o.matrixWorldNeedsUpdate = true; }
      });
      if (u.o.isInstancedMesh) u.o.instanceMatrix.needsUpdate = true;
    });
    if (D.lastSpread !== q.spread) D.verts.forEach(u => {
      const A = u.P.array, O = u.orig, d = u.d, s = q.spread;
      for (let i = 0; i < A.length; i++) A[i] = O[i] + d[i] * s;
      u.P.needsUpdate = true;
    });
    D.lastSpread = q.spread;

    // 2. 設備內部：外殼推開；托盤往機櫃正面（局部 -Z）階梯式抽出，越下層抽越長，每層都看得到
    this.explodeShells.forEach(s => s.position.copy(s.userData.origPos).addScaledVector(s.userData.explodeDir, q.open));
    this.explodeInstancedMeshes.forEach(mesh => {
      if (!mesh.userData.isTrayComponent) return;
      mesh.userData.originalMatrices.forEach((o, i) => {
        const h = Math.min(1, Math.max(0, (o.elements[13] + 1) / 2));
        t.makeTranslation(0, h * E.trayUp * q.open, -(E.trayOut[0] + (E.trayOut[1] - E.trayOut[0]) * h) * q.open); mesh.setMatrixAt(i, m.multiplyMatrices(t, o));
      });
      mesh.instanceMatrix.needsUpdate = true;
    });

    // 3. 各層抬升；天花板與電力線架同步（吊架保持接頂），牆與柱跟著拉高
    ['fiberTray', 'copperTray', 'powerTray'].forEach(n => { this.layers[n].position.y = E[n] * q.lift; });
    const lift = E.powerTray * q.lift, H = R.ceilingY; this.ceilingGroup.position.y = lift;
    this.roomWalls.forEach((w, i) => { const L0 = i < 2 ? R.ceilW : R.ceilD; w.scale.set((L0 + 2 * E.room * q.spread) / L0, (H + lift) / H, 1); w.position.y = (H + lift) / 2; });
    this.envColumns.forEach(c => { const h = c.userData.h + lift; c.scale.y = h / c.userData.h; c.position.y = c.userData.botY + h / 2; });
    // 地磚維持原尺寸，以房間中心往外多鋪
    D.tiles.forEach(u => { const g = 2 * E.room * q.spread; u.t.repeat.set(u.r.x * (1 + g / R.ceilW), u.r.y * (1 + g / R.ceilD)); u.t.offset.set((u.r.x - u.t.repeat.x) / 2, (u.r.y - u.t.repeat.y) / 2); });
    D.lods.forEach(l => l.o.levels.forEach((v, i) => { v.distance = p > 0 && i ? 1e4 : l.d[i]; }));     // 拆解時風牆一律用細部模型
  },

  // 分段路徑需要較長時間，且各段已自帶緩動，故 tween 用線性
  toggleExplode() {
    if (this._explodeAnimating) return;
    this.isExploded = !this.isExploded;
    document.getElementById('btn_toggle_explode').classList.toggle('active', this.isExploded);
    if (this.isExploded && !this.doorsOpen) this.toggleDoors();
    this._explodeAnimating = true;
    new TWEEN.Tween(this.explodeProgress).to({ val: this.isExploded ? 1 : 0 }, this.EXPLODE.ms)
      .onUpdate(() => this.updateExplodedView()).onComplete(() => { this._explodeAnimating = false; }).start();
    // 設備已外移：目前選用的視角改用拆解版/一般版機位
    const cam = document.querySelector('.btn-tool.active[id^="cam_"]'); if (cam) this.setCamera(cam.id.slice(4));
  },
});
