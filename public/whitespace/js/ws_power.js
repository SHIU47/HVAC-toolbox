// 800 VDC 櫃頂引下線（取代舊的斜拉長軟管）+ 上空線架整理
Object.assign(DTC, {
  // buildOverheadTrays() 仍負責支架/線架/光纖槽；只移除它畫的 48 條斜拉軟管與櫃後插頭
  trimOverheadTrays() {
    const M = this.materials, whip = new Set([M.whipHose, M.connBlue, M.connRed, M.jbox]);
    const dead = []; this.layers.powerTray.traverse(o => { if (o.isInstancedMesh && whip.has(o.material) && (o.count === 48 || o.count === 24 || (o.count === 12 && o.geometry.type === 'TubeGeometry'))) dead.push(o); });
    dead.forEach(o => o.parent.remove(o));
  },
  // 圓角矩形環：中心線取樣點 p、朝外法線 n、累計弧長 s（閉合）
  _trayLoop(X, Z, Rc, steps = 16) {
    const L = []; [[1, 1, Math.PI / 2], [1, -1, 0], [-1, -1, -Math.PI / 2], [-1, 1, Math.PI]].forEach(([sx, sz, a0]) => { for (let i = 0; i <= steps; i++) { const a = a0 - i / steps * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); L.push({ p: WSKit.V(sx * (X - Rc) + Rc * c, 0, sz * (Z - Rc) + Rc * s), n: WSKit.V(c, 0, s) }); } });
    L.push({ p: L[0].p.clone(), n: L[0].n.clone() }); let s = 0; L.forEach((q, i) => { if (i) s += q.p.distanceTo(L[i - 1].p); q.s = s; }); return L;
  },
  // 沿環每隔 pitch 取一個座標框：局部 X = 朝外、Y = 上、Z = 沿環
  _trayStep(L, pitch, y, fn, from = 0) {
    const tot = L[L.length - 1].s, n = Math.round(tot / pitch); let j = 1;
    for (let k = 0; k < n; k++) { const s = from + k * tot / n; while (j < L.length - 1 && L[j].s < s) j++; const f = (s - L[j - 1].s) / (L[j].s - L[j - 1].s || 1), p = L[j - 1].p.clone().lerp(L[j].p, f), nr = L[j - 1].n.clone().lerp(L[j].n, f).normalize(); p.y = y; fn(new THREE.Matrix4().makeBasis(nr, WSKit.UP, nr.clone().cross(WSKit.UP)).setPosition(p), k); }
  },
  // 等斷面沿環擠出：poly = 逆時針 [[朝外偏移, 高度]…]，每面獨立法線（硬邊）
  _trayExtrude(L, poly, y0) {
    const P = [], N = [], I = [], m = poly.length;
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % m], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l, o = P.length / 3;
      L.forEach(q => [a, b].forEach(v => { P.push(q.p.x + q.n.x * v[0], y0 + v[1], q.p.z + q.n.z * v[0]); N.push(q.n.x * nx, ny, q.n.z * nx); }));
      for (let k = 0; k < L.length - 1; k++) { const c = o + k * 2; I.push(c, c + 2, c + 1, c + 1, c + 2, c + 3); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
  },
  // 下線位置避開支撐站橫擔
  _dropX(x, gap = 0.075) { this.VR_LAYOUT.support.xs.forEach(s => { const d = x - s; if (Math.abs(d) < gap) x = s + (d >= 0 ? gap : -gap); }); return x; },

  // 銅纜網籃（Cat6A 管理網路）：50×100 mm 鍍鋅鋼絲網籃連續環，四束理線平鋪 + 魔鬼氈束帶 + 接地線，每櫃由內側滑落下線至櫃頂毛刷
  buildCopperTrayV2() {
    const K = WSKit, C = this.VR_LAYOUT.copper, R = this.VR_LAYOUT.rack, X = this.VR_LAYOUT.fiber.ringXHalf, Z = C.trayZ, W = C.trayW, H = C.trayH, y0 = C.trayY, Rc = 0.45, V = K.V, root = this.layers.copperTray;
    root.children.slice().forEach(o => root.remove(o));
    const B = new K.Batch(), L = this._trayLoop(X, Z, Rc), yb = y0 - H + 0.006;
    const loop = (o, y) => { const x = X + o, z = Z + o; return [[0, y, z], [x, y, z], [x, y, -z], [-x, y, -z], [-x, y, z], [0, y, z]]; };
    const run = (mk, o, y, r, seg = 6) => B.geo(mk, K.sweep(loop(o, y), r, { bend: Rc + o, seg, steps: 14 }));
    // 網籃：底部縱線 50 mm 間距、側壁兩道、上緣加粗
    for (let i = -4; i <= 4; i++) run('wsZinc', i * 0.05, y0 - H, 0.0028); [-1, 1].forEach(s => { run('wsZinc', s * W / 2, y0, 0.0036); run('wsZinc', s * W / 2, y0 - H * 0.36, 0.0028); run('wsZinc', s * W / 2, y0 - H * 0.7, 0.0028); });
    const u = K.sweep([[-W / 2, 0, 0], [-W / 2, -H, 0], [W / 2, -H, 0], [W / 2, 0, 0]], 0.0028, { bend: 0.015, seg: 6, steps: 3 });
    this._trayStep(L, 0.1, y0, m => B.put('wsZinc', u, m));
    // 每 3 m 一組快速接合片
    this._trayStep(L, 3, y0, m => B.at(m, b => { [-1, 1].forEach(s => [-0.012, -0.06].forEach(y => b.box('wsZinc', 0.005, 0.02, 0.09, s * (W / 2 + 0.004), y, 0).hex('wsZinc', 0.006, 0.006, s * (W / 2 + 0.009), y, 0, 'x'))); [-0.1, 0.1].forEach(x => b.box('wsZinc', 0.022, 0.004, 0.09, x, -H - 0.004, 0)); }), 0.35);
    // 理線：19 芯六角堆疊 ×4 束，貼籃底
    const rc = 0.0037, hex = [[0, 0]]; for (let q = -2; q <= 2; q++) for (let k = -2; k <= 2; k++) if ((q || k) && Math.abs(q + k) <= 2) hex.push([(q + k / 2) * rc * 2.04, k * rc * 1.77]);
    const lanes = [[-0.155, 'wsCatB'], [-0.055, 'wsCatG'], [0.05, 'wsCatB'], [0.155, 'wsCatK']], rB = rc * 5, yc = yb + rB;
    lanes.forEach(([o, mk]) => hex.forEach(([a, b]) => run(mk, o + a, yc + b, rc, 6)));
    this._trayStep(L, 0.45, yc, m => B.at(m, b => lanes.forEach(([o]) => b.at(K.tf(o, 0, 0), q => q.lathe('wsCatK', [[rB, -0.008], [rB + 0.0018, -0.008], [rB + 0.0018, 0.008], [rB, 0.008]], 0, 0, 0, 'z', 14)))), 0.2);
    // 等電位接地線沿外側壁
    run('wsGreen', W / 2 + 0.012, y0 - 0.03, 0.005, 8); this._trayStep(L, 1.5, y0 - 0.03, m => B.at(m, b => b.box('wsBrass', 0.018, 0.016, 0.022, W / 2 + 0.008, 0, 0)), 0.6);
    B.build(root);

    // ── 下線：理線沿籃內走一小段 → 越過內側壁的滑落片 → 垂降到櫃頂毛刷 ──
    const D = new K.Batch(), N = { network: 19, compute: 7, sidecar: 3 }, dx = -0.05;
    [[R.rowA_z, -1], [R.rowB_z, 1]].forEach(([rz, s]) => R.xs.forEach((rx, i) => {
      const n = N[this._rackType(i)], x = this._dropX(rx + dx), zi = s * (Z - W / 2), zb = rz + s * 0.42, yt = R.h + 0.02, mk = i % 2 ? 'wsCatB' : 'wsCatG', f = i < 6 ? 1 : -1;
      hex.slice(0, n).forEach(([a, b]) => {
        const c = new THREE.CatmullRomCurve3([V(x + f * 0.34, yc + rB + b, zi + s * 0.075 + a), V(x + f * 0.17, yc + rB * 1.7 + b, zi + s * 0.07 + a), V(x + a, y0 + 0.012 + b, zi + s * 0.03), V(x + a, y0 - 0.02, zi - s * (0.045 + b)), V(x + a, y0 - 0.2, zi - s * (0.066 + b)), V(rx + dx + a, (y0 + yt) / 2 - 0.1, (zi - s * 0.066 + zb) / 2 - s * b), V(rx + dx + a, yt + 0.12, zb - s * b), V(rx + dx + a, yt - 0.03, zb - s * b)], false, 'centripetal');
        D.geo(mk, K.sweep(null, rc, { curve: { c, n: 30 }, seg: 6 }));
      });
      const rr = n > 7 ? rB : n > 3 ? rc * 3.1 : rc * 2.2, zm = (zi - s * 0.066 + zb) / 2;
      [[y0 - 0.2, x, zi - s * 0.066], [(y0 + yt) / 2 - 0.1, rx + dx, zm], [yt + 0.12, rx + dx, zb]].forEach(([y, xx, z]) => D.lathe('wsCatK', [[rr, -0.009], [rr + 0.002, -0.009], [rr + 0.002, 0.009], [rr, 0.009]], xx, y, z, 'y', 16));
      // 滑落片：扣在網籃上緣的弧面
      D.at(K.tf(x, y0 - 0.052, zi - s * 0.0), b => b.put('wsBlack', new THREE.CylinderGeometry(0.05, 0.05, 0.1, 18, 1, true, s > 0 ? Math.PI * 0.5 : Math.PI, Math.PI * 0.5).rotateZ(Math.PI / 2), new THREE.Matrix4()));
    }));
    Object.values(D.build(root)).forEach(o => { o.userData.drop = y0; });
  },
  _rackType(i) { return this.VR_LAYOUT.rack.gpuIndices.includes(i) ? 'compute' : (i === 2 || i === 9) ? 'sidecar' : 'network'; },

  // 光纖槽道：槽身 + 外扣上蓋，90° 圓弧彎；接頭、上蓋扣、托架；每櫃側出口 + 套管下線
  buildFiberDuctV2() {
    const K = WSKit, F = this.VR_LAYOUT.fiber, R = this.VR_LAYOUT.rack, W = F.trayW, H = F.trayH, y0 = F.trayY, V = K.V, root = this.layers.fiberTray, L = this._trayLoop(F.ringXHalf, F.ringZHalf, 0.32), B = new K.Batch();
    root.children.slice().forEach(o => root.remove(o));
    const w = W / 2, h = H / 2, c = 0.006;
    B.geo('wsDuct', this._trayExtrude(L, [[-w + 0.014, -h], [w - 0.014, -h], [w - 0.008, -h + c], [w - 0.008, h - 0.02], [-w + 0.008, h - 0.02], [-w + 0.008, -h + c]], y0));
    B.geo('wsDuct', this._trayExtrude(L, [[-w, h - 0.026], [w, h - 0.026], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c]], y0));
    [-1, 1].forEach(s => B.geo('wsDuct', this._trayExtrude(L, [[s * w - 0.007 - (s > 0 ? 0 : -0.0), -0.012], [s * w + (s > 0 ? -0.004 : 0.007), -0.012], [s * w + (s > 0 ? -0.004 : 0.007), -0.004], [s * w - 0.007, -0.004]], y0)));      // 側壁加強筋
    this._trayStep(L, 1.8, y0, m => B.at(m, b => { b.box('wsDuct', W + 0.012, 0.008, 0.1, 0, -h - 0.002, 0); [-1, 1].forEach(s => { b.box('wsDuct', 0.008, H * 0.72, 0.1, s * (w + 0.001), -0.012, 0); [-1, 1].forEach(q => b.cyl('wsCatK', 0.007, 0.006, s * (w + 0.007), -0.012, q * 0.03, 'x', 14)); }); }), 0.5);      // 接頭
    this._trayStep(L, 0.6, y0, m => B.at(m, b => [-1, 1].forEach(s => b.box('wsDuct', 0.012, 0.034, 0.03, s * (w + 0.002), h - 0.022, 0))), 0.2);                                                         // 上蓋扣
    B.build(root);

    const D = new K.Batch(), rt = 0.0125;
    [[R.rowA_z, -1], [R.rowB_z, 1]].forEach(([rz, s]) => R.xs.forEach((rx, i) => {
      const n = this._rackType(i) === 'network' ? 2 : 1, xo = 0.05, x = this._dropX(rx + xo, 0.085), z0 = s * (F.ringZHalf + w), zb = rz + s * 0.42, yt = R.h + 0.02, zo = z0 + s * 0.052;
      // 側出口：方盒 + 向下喇叭口
      D.box('wsDuct', 0.09, 0.066, 0.07, x, y0 - 0.006, z0 + s * 0.03).box('wsDuct', 0.098, 0.01, 0.078, x, y0 + 0.03, z0 + s * 0.031).lathe('wsDuct', [[0.036, -0.03], [0.034, -0.022], [0.03, -0.012], [0.03, 0]], x, y0 - 0.038, z0 + s * 0.034, 'y', 24).cyl('wsCatK', 0.028, 0.004, x, y0 - 0.064, z0 + s * 0.034, 'y', 20);
      for (let k = 0; k < n; k++) {
        const a = n > 1 ? (k - 0.5) * 0.029 : 0, c = new THREE.CatmullRomCurve3([V(x + a, y0 - 0.05, z0 + s * 0.034), V(x + a, y0 - 0.17, z0 + s * 0.036), V((x + rx + xo) / 2 + a, (y0 + yt) / 2, (zo + zb) / 2), V(rx + xo + a, yt + 0.16, zb), V(rx + xo + a, yt - 0.03, zb)], false, 'centripetal'), len = c.getLength();
        D.geo('wsLoom', K.sweep(null, rt, { curve: { c, n: 28 }, seg: 12 }));
        for (let q = 0.02; q < len; q += 0.016) { const t = q / len, tg = c.getTangentAt(t); D.at(K.frame(c.getPointAt(t), tg), b => b.tor('wsLoom', rt, 0.0022, 0, 0, 0, 'y', Math.PI * 2, 10)); }      // 波紋套管
      }
      D.box('wsCatK', n > 1 ? 0.062 : 0.034, 0.014, 0.034, rx + xo, yt + 0.16, zb);
    }));
    Object.values(D.build(root)).forEach(o => { o.userData.drop = y0; });
  },

  // 800 VDC 引下線（每櫃 A/B 兩路）：插接箱 → 電纜固定頭 + 防拉網套 → 垂直引下 → 帶鎖扣快速接頭（插頭/插座）→ 櫃頂電纜固定頭進櫃
  WHIP: { rad: { compute: 0.021, network: 0.011, sidecar: 0.027 }, feeds: t => (t === 'sidecar' ? [-0.045, 0.045] : [0]) },   // 300 A / 23 A / 900 A(雙併)
  buildPowerWhips() {
    const K = WSKit, R = this.VR_LAYOUT.rack, BW = this.VR_LAYOUT.busway, W = this.WHIP, root = this.layers.powerTray;
    const yg = BW.y - BW.h / 2 - 0.012 - 0.17 - 0.02, yt = R.h, yIn = yt + 0.06;                     // 插接箱底 / 櫃頂固定頭頂
    const type = i => (R.gpuIndices.includes(i) ? 'compute' : (i === 2 || i === 9) ? 'sidecar' : 'network');
    [[R.rowA_z, -1], [R.rowB_z, 1]].forEach(([, s]) => R.xs.forEach((rx, i) => {
      const g = new THREE.Group(); g.userData.spreadUnit = true; root.add(g); const B = new K.Batch(), t = type(i), r = W.rad[t], px = this._busPlugX(rx);
      [[BW.outerZ, 'wsBlue'], [BW.innerZ, 'wsRed']].forEach(([bz, mk]) => {
        const z = s * bz;
        W.feeds(t).forEach((dx, k) => {
          const x0 = px + dx, x1 = rx + dx, yc = yt + (t === 'sidecar' ? 0.26 + k * 0.38 : 0.42);                                  // 雙併時兩組接頭上下錯開
          // 插接箱出線：六角固定頭 + 圓頂壓帽 + 防拉網套
          B.cyl('wsZinc', r * 1.75, 0.022, x0, yg - 0.011, z, 'y', 6).cyl('wsBlack', r * 1.45, 0.04, x0, yg - 0.042, z, 'y', 16, r * 1.15);
          B.cyl('wsZinc', r * 1.12, 0.2, x0, yg - 0.16, z, 'y', 10); for (let j = 0; j < 6; j++) B.tor('wsZinc', r * 1.12, 0.0018, x0, yg - 0.075 - j * 0.034, z, 'y');
          // 引下電纜（插接箱 → 插頭）
          const yp = yc + 0.39; B.cyl('wsRubber', r, yg - 0.26 - yp, x0, (yg - 0.26 + yp) / 2, z, 'y', 14);
          // 快速接頭：插頭尾套 → 插頭本體(握把肋) → 鎖扣環(供電色) → 插座本體(鎖扣桿) → 尾套
          B.cyl('wsBlack', r * 1.25, 0.07, x0, yp - 0.035, z, 'y', 16, r * 1.0).cyl('wsDark', r * 2.0, 0.11, x0, yp - 0.125, z, 'y', 20, r * 1.7);
          for (let j = 0; j < 4; j++) B.tor('wsBlack', r * 2.0 - 0.001, 0.0025, x0, yp - 0.09 - j * 0.022, z, 'y');
          B.cyl(mk, r * 2.35, 0.04, x0, yp - 0.2, z, 'y', 24).cyl('wsZinc', r * 2.4, 0.006, x0, yp - 0.18, z, 'y', 24);
          B.cyl('wsBlack', r * 2.15, 0.1, x0, yp - 0.27, z, 'y', 20).box('wsYellow', r * 1.6, 0.03, 0.004, x0, yp - 0.265, z - s * r * 2.16);   // 800 VDC 警示貼
          B.box('wsZinc', 0.012, 0.06, r * 1.0, x0 + r * 2.2, yp - 0.245, z).box('wsRed', 0.016, 0.018, r * 1.2, x0 + r * 2.2, yp - 0.21, z);    // 鎖扣桿
          B.cyl('wsBlack', r * 1.25, 0.07, x0, yc + 0.035, z, 'y', 16, r * 1.7);
          // 櫃側電纜（插座 → 櫃頂固定頭），自然垂弧接回機櫃中心線
          const c = new THREE.CubicBezierCurve3(K.V(x0, yc, z), K.V(x0, yc - (yc - yIn) * 0.4, z), K.V(x1, yIn + (yc - yIn) * 0.4, z), K.V(x1, yIn, z));
          B.geo('wsRubber', K.sweep(null, r, { curve: { c, n: 18 }, seg: 16 }));
        });
      });
      B.build(g);
    }));
  },
});
