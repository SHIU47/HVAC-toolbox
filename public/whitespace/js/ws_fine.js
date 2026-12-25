// 外觀細部：風牆機組、上空支架/線架、熱通道封閉的型材化，以及陰影按需更新
Object.assign(DTC, {
  // ── 風牆：由 buildFanWalls() 每台呼叫一次；c = 該台的群組與站位（局部座標，-X 出風面）──
  fanwallFine(c) {
    const K = WSKit, { FW, xFace, guardR: gR } = c, w = FW.w, h = FW.h, d = FW.d, mk = 'fanwallCasing', at = (g, fn) => { const B = new K.Batch(); fn(B); B.build(g); };
    K.texMat('wsDp', 256, 256, (g, W) => {
      g.fillStyle = '#f8fafc'; g.fillRect(0, 0, W, W); g.fillStyle = '#111827'; g.textAlign = 'center'; g.font = `700 26px ${K.FONT}`; g.fillText('Pa', 128, 186); g.font = `600 17px ${K.FONT}`; g.fillText('FILTER ΔP', 128, 214); g.strokeStyle = '#111827';
      for (let i = 0; i <= 25; i++) { const a = Math.PI * (1.15 + i / 25 * 0.7), R = i % 5 ? 92 : 82; g.lineWidth = i % 5 ? 2 : 4; g.beginPath(); g.moveTo(128 + Math.cos(a) * R, 140 + Math.sin(a) * R); g.lineTo(128 + Math.cos(a) * 104, 140 + Math.sin(a) * 104); g.stroke(); if (!(i % 5)) { g.font = `600 17px ${K.FONT}`; g.fillText(i * 10, 128 + Math.cos(a) * 64, 146 + Math.sin(a) * 64); } }
      g.strokeStyle = '#dc2626'; g.lineWidth = 4; g.beginPath(); g.moveTo(128, 140); g.lineTo(128 + Math.cos(Math.PI * 1.42) * 94, 140 + Math.sin(Math.PI * 1.42) * 94); g.stroke();
    });
    // 側板：可拆面板 + 摺邊 + 鉸鏈 + 四分之一轉鎖扣 + 把手
    [[c.sideP, 1], [c.sideN, -1]].forEach(([g, s]) => at(g, B => {
      const z = v => s * (d / 2 + v);
      B.box(mk, w - 0.1, h - 0.2, 0.006, 0, 0.02, z(0.002)); [-1, 1].forEach(a => B.box('wsRubber', 0.004, h - 0.196, 0.003, a * (w / 2 - 0.049), 0.02, z(0.002)).box('wsRubber', w - 0.096, 0.004, 0.003, 0, 0.02 + a * (h / 2 - 0.099), z(0.002)));
      [-0.8, 0, 0.8].forEach(y => { B.cyl('wsZinc', 0.009, 0.1, -w / 2 + 0.05, y, z(0.01), 'y', 14).box('wsZinc', 0.036, 0.08, 0.003, -w / 2 + 0.072, y, z(0.0065)); B.cyl('wsBlack', 0.016, 0.01, w / 2 - 0.072, y - 0.12, z(0.009), 'z', 22).box('wsZinc', 0.006, 0.022, 0.004, w / 2 - 0.072, y - 0.12, z(0.015)); });
      [-1, 1].forEach(q => B.box('wsZinc', 0.014, 0.014, 0.03, w / 2 - 0.13, -0.32 + q * 0.08, z(0.02))); B.box('wsBlack', 0.016, 0.2, 0.014, w / 2 - 0.13, -0.32, z(0.04));
      for (let i = 0; i < 10; i++) B.box('wsBlack', 0.42, 0.006, 0.001, -0.08, -0.62 - i * 0.022, z(0.0055)).box(mk, 0.42, 0.003, 0.014, -0.08, -0.614 - i * 0.022, z(0.01), s * 0.6);
      if (s > 0) { // 濾網差壓錶（既有傳送器上方）+ 取樣管
        B.at(K.tf(w / 2 - 0.12, 0.52, z(0.004)), b => b.lathe('wsDark', [[0, 0], [0.05, 0], [0.05, 0.02], [0.046, 0.024], [0.042, 0.024], [0.042, 0.02], [0, 0.02]], 0, 0, 0, 'z', 36).face('wsDp', 0.042, 0, 0, 0.0205));
        [-0.012, 0.012].forEach(x => B.cyl(x < 0 ? 'wsBlue' : 'wsRed', 0.003, 0.08, w / 2 - 0.12 + x, 0.43, z(0.014), 'y', 8));
      }
    }));
    K.plate(c.sideP, c.name, [c.name, `冰水風牆 ‧ ${WSEngine.D.fan.ratedKW} kW`], 0.3, [-0.08, 0.72, d / 2 + 0.0062], 0, { accent: '#0ea5e9' });
    // 頂板：補強肋、檢修蓋
    at(c.top, B => { [-0.8, -0.4, 0.4, 0.8].forEach(z => B.box(mk, w - 0.06, 0.014, 0.04, 0, h / 2 + 0.007, z)); [-1, 1].forEach(a => B.box(mk, 0.02, 0.012, d - 0.02, a * (w / 2 - 0.012), h / 2 + 0.006, 0)); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => B.box('wsZinc', 0.07, 0.008, 0.07, a * (w / 2 - 0.06), h / 2 + 0.004, b * (d / 2 - 0.08))); });
    // 出風面：隔板前緣摺邊、外框螺絲、護網固定夾
    at(c.cells, B => {
      const ly = c.arrY1 - c.arrY0, lz = c.arrZ1 - c.arrZ0, ym = (c.arrY0 + c.arrY1) / 2;
      for (let i = 1; i < c.cellZs.length; i++) B.box('fanwallTrim', 0.012, ly, 0.02, xFace + 0.004, ym, c.arrZ0 + c.cellW * i);
      for (let j = 1; j < c.cellYs.length; j++) B.box('fanwallTrim', 0.012, 0.02, lz, xFace + 0.0035, c.arrY0 + c.cellH * j, 0);
    });
    at(c.guard, B => c.cellYs.forEach(y => c.cellZs.forEach(z => {
      for (let k = 0; k < 4; k++) { const a = (k + 0.5) * Math.PI / 2; B.cyl('wsZinc', 0.008, 0.008, c.xGuard, y + Math.sin(a) * gR, z + Math.cos(a) * gR, 'x', 14).hex('wsZinc', 0.005, 0.006, c.xGuard - 0.006, y + Math.sin(a) * gR, z + Math.cos(a) * gR, 'x'); }
      B.lathe('wsDark', [[0, -0.003], [gR * 0.13, -0.003], [gR * 0.13, 0.001], [0, 0.003]], c.xGuard - 0.003, y, z, 'x', 28);
    })));
    // 機身：外框螺絲、可調腳、機頂閥組（球閥 → 過濾器 / PICV → 溫度感測）
    at(c.body, B => {
      const xo = xFace - 0.021; [-1, 1].forEach(a => { for (let i = 0; i < 6; i++) B.cyl('wsZinc', 0.0055, 0.004, xo, -0.9 + i * 0.37, a * (d / 2 - 0.015), 'x', 10); for (let i = 0; i < 7; i++) B.cyl('wsZinc', 0.0055, 0.004, xo, h / 2 - 0.02, -1.02 + i * 0.34, 'x', 10); });
      const P = (t, x, y, r, ...a) => K.put(B, t, [x, y, c.hdrZ], [0, 1, 0], r, [0, 0, -1], ...a), r = c.hdrR, y0 = h / 2;
      c.hdrXs.forEach((x, k) => {
        P('ball', x, y0 + 0.11, r * 0.95); P(k ? 'control' : 'strainer', x, y0 + 0.34, r); P('sensor', x, y0 + 0.54, r);
        B.lathe('wsZinc', [[r, 0], [c.insulR + 0.003, 0], [c.insulR + 0.003, 0.03], [r, 0.03]], x, c.bareTop - 0.004, c.hdrZ, 'y', 32); B.lathe('wsRubber', [[r, 0], [r + 0.012, 0], [r + 0.012, 0.012], [r, 0.012]], x, y0 + 0.002, c.hdrZ, 'y', 24);
        for (let y = c.bareTop + 0.5; y < c.ceilLocalY - 0.2; y += 0.6) B.lathe('wsZinc', [[c.insulR, -0.012], [c.insulR + 0.002, -0.012], [c.insulR + 0.002, 0.012], [c.insulR, 0.012]], x, y, c.hdrZ, 'y', 32);
        B.lathe(k ? 'wsFwsR' : 'wsPaint', [[c.insulR, 0], [c.insulR + 0.0015, 0], [c.insulR + 0.0015, 0.08], [c.insulR, 0.08]], x, c.bareTop + 0.22, c.hdrZ, 'y', 32);
      });
    });
  },

  // ── app.js 舊函式建的方條零件：外形尺寸與擺放矩陣不變，只把幾何換成實際型材 ──
  refineLegacy() {
    const K = WSKit, M = this.materials, name = new Map(Object.entries(M).map(([k, v]) => [v, k])), Bx = (...a) => new THREE.BoxGeometry(...a), I = new THREE.Matrix4(), mg = L => K.merge(L.map(([g, ...t]) => [g, t.length ? K.tf(...t) : I]));
    const plate = (L, w, t, end) => {       // 沿 X 的薄板，每 100 mm 一個 28×14 長孔
      const s = new THREE.Shape(); s.moveTo(-L / 2, -w / 2); s.lineTo(L / 2, -w / 2); s.lineTo(L / 2, w / 2); s.lineTo(-L / 2, w / 2); s.closePath();
      const n = Math.floor((L - 2 * end) / 0.1), a = w * 0.13, b = 0.014 - a; for (let i = 0; i <= n; i++) { const x = (i - n / 2) * 0.1, p = new THREE.Path(); p.moveTo(x - b, -a); p.absarc(x + b, 0, a, -Math.PI / 2, Math.PI / 2, false); p.absarc(x - b, 0, a, Math.PI / 2, Math.PI * 1.5, false); s.holes.push(p); }
      return new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -t / 2);
    };
    const t = 0.0035;
    // C 型鋼（橫擔）：底面沖孔、開口朝上帶內捲邊
    const strut = (L, h, w) => mg([[plate(L, w, t, 0.04), 0, -h / 2 + t / 2, 0, Math.PI / 2], ...[-1, 1].flatMap(s => [[Bx(L, h, t), 0, 0, s * (w / 2 - t / 2)], [Bx(L, t, w * 0.24), 0, h / 2 - t / 2, s * w * 0.38], [Bx(L, h * 0.18, t), 0, h / 2 - h * 0.09, s * w * 0.27]])]);
    // 方形沖孔立柱：±Z 兩面沖孔
    const post = (L, w) => mg([...[-1, 1].map(s => [plate(L, w, t, 0.05), 0, 0, s * (w / 2 - t / 2)]), ...[-1, 1].map(s => [Bx(L, t, w), 0, s * (w / 2 - t / 2), 0])]);
    // 鋁擠型：四面 T 槽
    const alu = (L, a, b) => {
      const g = Math.min(a, b) * 0.13, e = Math.min(a, b) * 0.2, A = a / 2, C = b / 2, s = new THREE.Shape(), P = [[-A, -C], [-g, -C], [-g, -C + e], [g, -C + e], [g, -C], [A, -C], [A, -g], [A - e, -g], [A - e, g], [A, g], [A, C], [g, C], [g, C - e], [-g, C - e], [-g, C], [-A, C], [-A, g], [-A + e, g], [-A + e, -g], [-A, -g]];
      P.forEach((p, i) => (i ? s.lineTo(...p) : s.moveTo(...p))); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false }).translate(0, 0, -L / 2).rotateY(Math.PI / 2);      // 斷面 (z, y)，沿 X
    };
    const rail = (L, h, w) => mg([[Bx(L, h, t)], ...[-1, 1].map(s => [Bx(L, t, w), 0, s * (h / 2 - t / 2), 0])]);      // 梯架側軌（工字斷面）
    const rb = (w, h, d, b = 0.004) => K.rboxG(w, h, d, Math.min(b, Math.min(w, h, d) * 0.2));
    const screws = (w, h, d, i, r) => [-1, 1].flatMap(z => [-1, 1].flatMap(x => [-1, 1].map(y => [new THREE.CylinderGeometry(r, r, 0.003, 8).rotateX(Math.PI / 2), x * (w / 2 - i), y * (h / 2 - i), z * d / 2])));
    // 沿哪一軸最長就轉到那一軸；fn(L, 垂直向尺寸, 橫向尺寸) 一律沿 X 建模
    const along = (p, fn) => (p.width >= p.height && p.width >= p.depth ? fn(p.width, p.height, p.depth) : p.height >= p.depth ? fn(p.height, p.width, p.depth).rotateZ(Math.PI / 2) : fn(p.depth, p.height, p.width).rotateY(Math.PI / 2));

    const swap = o => {
      const g = o.geometry, p = g.parameters, k = name.get(o.material); if (!p) return null;
      if (g.type === 'CylinderGeometry' && p.radialSegments > 6 && p.radialSegments < 24) return new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, p.radiusTop > 0.012 ? 24 : 14);
      if (g.type === 'TorusGeometry' && p.arc) return new THREE.TorusGeometry(p.radius, p.tube, 12, 24, p.arc);
      if (g.type !== 'BoxGeometry') return null;
      const { width: w, height: h, depth: d } = p, mx = Math.max(w, h, d), mn = Math.min(w, h, d);
      if (k === 'steelFrame') {
        if (mx >= 0.6) return along(p, (L, a, b) => (h === mx ? post(L, a) : strut(L, a, b)));
        if (w === 0.1 && h === 0.02 && d === 0.1) return mg([-1, 1].flatMap(s => [[rb(0.006, 0.13, 0.13, 0.002), s * 0.033, -0.005, 0], ...[-1, 1].flatMap(a => [-1, 1].map(b => [new THREE.CylinderGeometry(0.008, 0.008, 0.008, 6).rotateZ(Math.PI / 2), s * 0.04, -0.005 + a * 0.045, b * 0.045]))])).rotateX(-Math.PI / 4);
        if (w === d && h === 0.02) return mg([[rb(w, h * 0.6, d), 0, h * 0.2, 0], ...[-1, 1].flatMap(x => [-1, 1].flatMap(z => [[new THREE.CylinderGeometry(0.006, 0.006, h * 0.5, 6), x * w * 0.37, -h * 0.25, z * d * 0.37], [new THREE.CylinderGeometry(0.0035, 0.0035, h * 0.9, 6), x * w * 0.37, -h * 0.35, z * d * 0.37]]))]);      // 頂板 + 錨栓
      }
      if (k === 'trayRail') return mx > 1 ? along(p, rail) : rb(w, h, d);
      if (k === 'hotAisleDark' && mx > 1 && mn >= 0.04) return along(p, alu);
      if (k === 'fiberDuct') {
        if (mx > 1) return along(p, (L, H, W) => {     // 槽身 + 外扣上蓋 + 卡扣 + 底部補強肋
          const n = Math.round(L / 0.3), q = [...Array(n).keys()].map(i => (i + 0.5 - n / 2) * L / n);
          return mg([[rb(L, H * 0.84, W * 0.93, 0.006), 0, -H * 0.08, 0], [rb(L, H * 0.24, W, 0.006), 0, H * 0.38, 0], ...q.flatMap(x => [...[-1, 1].map(s => [rb(0.03, H * 0.42, 0.01), x, H * 0.16, s * (W / 2 - 0.003)]), [Bx(0.008, 0.004, W * 0.86), x + L / n / 2, -H * 0.5 + 0.0005, 0]])]);
        });
        return rb(w, h, d, 0.006);
      }
      if (k === 'jbox' || k === 'tapOffBox') return mg([[rb(w, h, d, 0.006)], ...screws(w, h, d, 0.011, 0.004), ...(k === 'tapOffBox' ? [-1, 1].flatMap(s => [0, 1, 2, 3].map(i => [Bx(0.003, 0.005, d * 0.66), s * w / 2, -0.03 + i * 0.02, 0])) : [[rb(w * 0.86, h * 0.8, d + 0.006, 0.003)]])]);
      if (k === 'buswayFeedBox') return mg([[rb(w, h, d, 0.006)], ...(w > 0.3 ? [...screws(w, h, d, 0.018, 0.005), [rb(w * 0.86, h * 0.84, d + 0.005, 0.0025)], ...[0, 1, 2, 3, 4].map(i => [Bx(w * 0.5, 0.004, d + 0.012), 0, -h * 0.3 + i * 0.013, 0])] : [])]);
      if (k === 'hotAisleBlind' || k === 'buswayAlu' || k === 'buswayDisplay') return mn >= 0.012 ? rb(w, h, d) : null;
      if (['steelFrame', 'breakerBlack', 'breakerToggle', 'hotAisleDark'].includes(k)) return mn >= 0.01 ? rb(w, h, d, 0.003) : null;
      return null;
    };
    const done = new Map();
    [this.layers.fiberTray, this.layers.powerTray, this.containGroup].forEach(r => r.traverse(o => { if (!o.isMesh || !o.material) return; if (!done.has(o.geometry)) done.set(o.geometry, swap(o)); const g = done.get(o.geometry); if (g) o.geometry = g; }));
    this._refineContainment();
  },

  // 熱通道封閉：滑門把手/吊輪/下導輪、玻璃壓條、立柱底座
  _refineContainment() {
    const K = WSKit, C = this.VR_LAYOUT.containment, R = this.VR_LAYOUT.rack, B = new K.Batch(), top = R.h, yG = (R.h + C.topY) / 2, yT = C.topY - 0.3;
    [-1, 1].forEach(s => {
      const x = s * C.halfW;
      [-1, 1].forEach(q => {
        [-1, 1].forEach(f => { [-1, 1].forEach(e => B.cyl('wsSteel', 0.007, 0.03, x + f * 0.03, 1.05 + e * 0.17, q * 0.09, 'x', 14)); B.cyl('wsSteel', 0.011, 0.44, x + f * 0.05, 1.05, q * 0.09, 'y', 20); });
        [0.18, 0.72].forEach(z => B.box('wsSteel', 0.05, 0.05, 0.075, x, top - 0.085, q * z).cyl('wsBlack', 0.02, 0.014, x + s * 0.046, top - 0.045, q * z, 'x', 24).hex('wsZinc', 0.008, 0.02, x + s * 0.05, top - 0.045, q * z, 'x'));
        [0.035, top - 0.115].forEach(y => B.box('wsZinc', 0.036, 0.05, C.wallZ - 0.05, x, y, q * C.wallZ / 2)); [0.032, C.wallZ - 0.036].forEach(z => B.box('wsZinc', 0.036, top - 0.14, 0.022, x, top / 2 - 0.04, q * z));
      });
      B.box('wsZinc', 0.05, 0.008, C.wallZ * 2, x, 0.004, 0);                                                        // 下導軌
      [top + 0.045, C.topY - 0.02].forEach(y => B.box('wsZinc', 0.036, 0.02, C.wallZ * 2 - 0.1, x, y, 0));
    });
    const xs = [-1, -0.5, 0, 0.5, 1].map(f => f * C.halfW);
    [-1, 1].forEach(s => {
      const z = s * C.wallZ;
      for (let i = 0; i < 4; i++) { const xm = (xs[i] + xs[i + 1]) / 2, L = xs[1] - xs[0] - 0.1; [top + 0.012, yG - 0.04, yG + 0.04, yT - 0.01].forEach(y => B.box('wsRubber', L, 0.018, 0.04, xm, y, z)); [-1, 1].forEach(a => [[top + 0.02, yG - 0.03], [yG + 0.03, yT]].forEach(([a0, a1]) => B.box('wsRubber', 0.014, a1 - a0, 0.04, xm + a * (L / 2 + 0.007), (a0 + a1) / 2, z))); }
      xs.forEach(x => { B.box('hotAisleDark', 0.14, 0.012, 0.13, x, top + 0.018, z); [-1, 1].forEach(a => B.hex('wsZinc', 0.007, 0.008, x + a * 0.06, top + 0.028, z + s * 0.055)); });
    });
    B.build(this.containGroup, { shadow: false });
  },

  // 場景幾乎全靜態：只有拆解/圖層/視角動畫進行中，或狀態改變時才重算陰影圖
  refreshShadows() {
    const S = this.renderer.shadowMap, L = this.layers; this._shN = (this._shN || 0) + 1;
    const key = Object.keys(L).map(k => +L[k].visible).join('') + (this.cfdMode ? 'c' : '') + (this._explodeAnimating ? 'e' + this._shN : this.isExploded ? 'x' : '') + (this._shN < 10 ? this._shN : '');
    S.autoUpdate = false; if (key !== this._shKey) { this._shKey = key; S.needsUpdate = true; }
  },
});
