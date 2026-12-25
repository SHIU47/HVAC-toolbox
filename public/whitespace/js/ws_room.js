// 房間、燈光、色彩管理（取代 setupLighting / buildEnvironment 的呼叫，原函式保留）
Object.assign(DTC, {
  setupLightingV2() {
    const r = this.renderer, S = this.scene;
    r.outputEncoding = THREE.sRGBEncoding; r.toneMappingExposure = 0.8;
    S.background = new THREE.Color(0x080c14).convertSRGBToLinear(); S.fog = null;
    // 簡單棚燈環境做成 PMREM，金屬件才有東西可以反射
    const env = new THREE.Scene(), bm = c => new THREE.MeshBasicMaterial({ color: new THREE.Color(c, c, c * 1.03), side: THREE.DoubleSide });
    const shell = new THREE.Mesh(new THREE.BoxGeometry(20, 8, 20), bm(0.32)); env.add(shell);
    const fl = new THREE.Mesh(new THREE.BoxGeometry(19.9, 0.1, 19.9), bm(0.2)); fl.position.y = -3.9; env.add(fl);
    for (let i = -2; i <= 2; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(14, 0.05, 1.1), bm(5)); l.position.set(0, 3.8, i * 3.4); env.add(l); }
    [-1, 1].forEach(s => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 3, 9), bm(1.1)); l.position.set(s * 9.8, 0.5, 0); env.add(l); });
    const pm = new THREE.PMREMGenerator(r); S.environment = pm.fromScene(env, 0.03).texture; pm.dispose();

    S.add(new THREE.HemisphereLight(0xffffff, 0x3a4656, 0.3));
    const key = new THREE.DirectionalLight(0xffffff, 0.8); key.position.set(5, 11, 8); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); const c = key.shadow.camera; c.left = -10; c.right = 10; c.top = 9; c.bottom = -9; c.near = 1; c.far = 30; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
    S.add(key);
    const f = new THREE.DirectionalLight(0xdfe9ff, 0.35); f.position.set(-7, 6, -6); S.add(f);
    const a = new THREE.PointLight(0xfff4e6, 0.5, 7, 1.6); a.position.set(0, 2.6, 0); S.add(a);    // 熱通道內照明
  },

  buildEnvironmentV2() {
    const R = this.VR_LAYOUT.room, K = WSKit, W = R.ceilW, D = R.ceilD, H = R.ceilingY, S = this.scene;
    K.initMats();
    const rep = (key, w, h, draw, rx, ry, std) => { const m = K.texMat(key, w, h, draw, std); m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; m.map.repeat.set(rx, ry); return m; };
    // 高架地板 600×600 HPL 面板
    const floorM = rep('wsFloor', 256, 256, (g, w, h) => {
      g.fillStyle = '#151c27'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${i % 2 ? '120,145,175' : '0,0,0'},0.10)`; g.fillRect((i * 97) % 256, (i * 57 + (i >> 5) * 13) % 256, 2, 2); }
      g.strokeStyle = '#2b3647'; g.lineWidth = 3; g.strokeRect(0, 0, w, h); g.fillStyle = '#3a475a'; [[12, 12], [244, 12], [12, 244], [244, 244]].forEach(p => { g.beginPath(); g.arc(p[0], p[1], 4, 0, 7); g.fill(); });
    }, W / 0.6, D / 0.6, { metalness: 0, roughness: 0.82, envMapIntensity: 0.35 });
    const wallM = k => rep('wsWall' + k, 256, 256, (g, w, h) => { g.fillStyle = '#18202d'; g.fillRect(0, 0, w, h); g.fillStyle = '#0d131c'; g.fillRect(0, 0, 2, h); g.fillRect(w - 2, 0, 2, h); }, k / 1.2, 1, { metalness: 0, roughness: 0.9, envMapIntensity: 0.35 });
    const ceilM = rep('wsCeil', 256, 256, (g, w, h) => { g.fillStyle = '#1e293b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#111925'; g.lineWidth = 8; g.strokeRect(0, 0, w, h); }, W / 0.6, D / 0.6, { metalness: 0.0, roughness: 0.8 });
    const grille = rep('wsGrille', 64, 64, (g, w, h) => { g.fillStyle = '#080b10'; g.fillRect(0, 0, w, h); g.strokeStyle = '#344154'; g.lineWidth = 10; g.strokeRect(0, 0, w, h); }, 1, 1, { metalness: 0.3, roughness: 0.6 });
    const pl = (w, h, m, x, y, z, rx, ry, p = S) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.set(rx, ry, 0); o.receiveShadow = true; p.add(o); return o; };
    pl(W, D, floorM, 0, 0, 0, -Math.PI / 2, 0);
    // 牆面只畫朝內那一面：從房外俯瞰時自動透空
    this.roomWalls = [pl(W, H, wallM(W), 0, H / 2, -D / 2, 0, 0), pl(W, H, wallM(W), 0, H / 2, D / 2, 0, Math.PI),
      pl(D, H, wallM(D), -W / 2, H / 2, 0, 0, Math.PI / 2), pl(D, H, wallM(D), W / 2, H / 2, 0, 0, -Math.PI / 2)];

    const C = this.ceilingGroup = new THREE.Group(); S.add(C);
    pl(W, D, ceilM, 0, H, 0, Math.PI / 2, 0, C);
    const g2 = (w, d, x, z) => { const o = pl(w, d, grille, x, H - 0.012, z, Math.PI / 2, 0, C), uv = o.geometry.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * w / 0.1, uv.getY(i) * d / 0.1); };
    const ct = this.VR_LAYOUT.containment, fw = this.VR_LAYOUT.fanwall;
    g2(ct.halfW * 2, ct.wallZ * 2 - 0.12, 0, 0);                                                     // 熱通道頂回風格柵 → 天花回風層
    g2(0.6, D - 1.2, W / 2 - 0.45, 0);                                                                // 風牆背側回風口
    const led = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }); this.materials.wsLamp = led;
    const lamps = []; [-4.5, -3, 3, 4.5].forEach(z => [-6, -3.6, -1.2, 1.2, 3.6].forEach(x => lamps.push([x, z])));
    const lm = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.2, 0.3).rotateX(Math.PI / 2), led, lamps.length); lamps.forEach((p, i) => lm.setMatrixAt(i, K.tf(p[0], H - 0.01, p[1]))); C.add(lm);

    // 建築柱（座標/userData 與原版相同，供拆解圖拉伸）、踢腳、防撞護角
    this.envColumns = []; const bot = R.floorY, cg = new THREE.BoxGeometry(0.4, H - bot, 0.4), cm = K.mat('wsCol', 0x1a2433, 0.05, 0.75);
    R.colXs.forEach(x => [-1, 1].forEach(s => { const c = new THREE.Mesh(cg, cm); c.position.set(x, (H + bot) / 2, s * R.colZ); c.castShadow = c.receiveShadow = true; c.userData = { botY: bot, h: H - bot }; this.envColumns.push(c); S.add(c); }));
    const B = new K.Batch();
    B.box('wsDark', W, 0.1, 0.015, 0, 0.05, -D / 2 + 0.008); B.box('wsDark', 0.015, 0.1, D, -W / 2 + 0.008, 0.05, 0).box('wsDark', 0.015, 0.1, D, W / 2 - 0.008, 0.05, 0);
    // 熱通道地面：黃黑警示框（不再整片塗紅）
    [-1, 1].forEach(s => B.box('wsYellow', ct.halfW * 2 - 0.1, 0.003, 0.05, 0, 0.003, s * 0.62));
    B.build(S, { shadow: false, uber: false });      // 拆解邏輯以 wsDark 材質辨識踢腳
  },

  // 全部建完後：顏色轉線性、貼圖標 sRGB、關掉會多跑一次場景的 transmission
  finalizeLook() {
    this.refineLegacy();      // js/ws_fine.js
    const seen = new Set(), tx = new Set();
    this.scene.traverse(o => {
      if (o.isLight || !o.material) return;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
        if (seen.has(m)) return; seen.add(m);
        if (m.color) m.color.convertSRGBToLinear(); if (m.emissive) m.emissive.convertSRGBToLinear();
        if (m.transmission) m.transmission = 0;
        [m.map, m.emissiveMap].forEach(t => { if (t && !tx.has(t)) { tx.add(t); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; t.needsUpdate = true; } });
        if (m.isMeshBasicMaterial) m.toneMapped = false;
        m.needsUpdate = true;
      });
    });
    const M = this.materials;
    Object.assign(M.containmentPanel, { opacity: 0.08, roughness: 0.15, envMapIntensity: 0.3, depthWrite: false }); M.containmentPanel.color.setHex(0x7fa6c4);
    [[M.buswayFeedBox, 0x475569], [M.tapOffBox, 0x334155], [M.jbox, 0x475569], [M.steelFrame, 0x76818d], [M.trayRail, 0x66717e], [M.wsShell, 0x3d4855]].forEach(([m, c]) => m && m.color.setHex(c).convertSRGBToLinear());
    M.hotAisleDark.color.setHex(0x39424d).convertSRGBToLinear(); M.hotAisleBlind.color.setHex(0x3a4048).convertSRGBToLinear();
    this.containGroup.traverse(o => { if (o.geometry && o.geometry.type === 'PlaneGeometry' && o.rotation.x < -1.5) o.material.opacity = 0.16; });   // 原紅色地面標示淡化
    M.fanwallCasing.color.setHex(0x465261).convertSRGBToLinear(); Object.assign(M.fanwallCasing, { metalness: 0.25, roughness: 0.45 });   // 深灰烤漆機殼
    M.fanwallGrille.color.setHex(0x9aa3ad).convertSRGBToLinear();
  },

  // animate() 每格呼叫：流向箭頭依實際流速方向捲動
  tick() {
    const n = performance.now(), dt = Math.min(0.1, (n - (this._tk || n)) / 1000); this._tk = n;
    this.refreshShadows();
    if (this.textures.wsFlow) this.textures.wsFlow.offset.y -= dt * 0.7;
  },
});
