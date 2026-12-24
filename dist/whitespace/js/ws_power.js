// 800 VDC 櫃頂引下線（取代舊的斜拉長軟管）+ 上空線架整理
Object.assign(DTC, {
  // buildOverheadTrays() 仍負責支架/線架/光纖槽；只移除它畫的 48 條斜拉軟管與櫃後插頭
  trimOverheadTrays() {
    const M = this.materials, whip = new Set([M.whipHose, M.connBlue, M.connRed, M.jbox]);
    const dead = []; this.layers.powerTray.traverse(o => { if (o.isInstancedMesh && whip.has(o.material) && (o.count === 48 || o.count === 24 || (o.count === 12 && o.geometry.type === 'TubeGeometry'))) dead.push(o); });
    dead.forEach(o => o.parent.remove(o));
  },
  // 銅纜網籃環：取代 buildOverheadTrays() 的直段拼接（轉角互相穿出），改為一整圈連續網籃，四角圓弧彎、纜束沿同一路徑轉彎
  buildCopperTrayV2() {
    const K = WSKit, C = this.VR_LAYOUT.copper, X = this.VR_LAYOUT.fiber.ringXHalf, Z = C.trayZ, W = C.trayW, H = C.trayH, y0 = C.trayY, Rc = 0.45, root = this.layers.copperTray;
    root.children.slice().forEach(o => root.remove(o));
    const B = new K.Batch(), V = K.V;
    // 偏移 o（向外為正）的圓角矩形路徑，起訖點在 +z 長邊中點
    const loop = (o, y) => { const x = X + o, z = Z + o; return [[0, y, z], [x, y, z], [x, y, -z], [-x, y, -z], [-x, y, z], [0, y, z]]; };
    const rod = (o, y, r) => B.geo('wireBasket', K.sweep(loop(o, y), r, { bend: Rc + o, seg: 6, steps: 14 }));
    [-0.15, -0.05, 0.05, 0.15].forEach(o => rod(o, y0 - H, 0.004));                       // 底部縱向鋼線
    [-W / 2, W / 2].forEach(o => { rod(o, y0, 0.0045); rod(o, y0 - H / 2, 0.004); });    // 側邊上緣 + 中段
    // 纜束平躺在網籃底部，與網籃同心轉彎
    const rb = 0.022; [-0.12, 0, 0.12].forEach(o => B.geo('copperTube', K.sweep(loop(o, y0 - H + 0.004 + rb), rb, { bend: Rc + o, seg: 10, steps: 14 })));
    // 橫向 U 形鋼線：沿中心線每 0.1 m 一道，轉角處垂直於切線
    const u = K.sweep([[-W / 2, 0, 0], [-W / 2, -H, 0], [W / 2, -H, 0], [W / 2, 0, 0]], 0.004, { bend: 0.02, seg: 6, steps: 4 });
    const P = []; [[1, 1, Math.PI / 2], [1, -1, 0], [-1, -1, -Math.PI / 2], [-1, 1, Math.PI]].forEach(([sx, sz, a0]) => { for (let i = 0; i <= 24; i++) { const a = a0 - i / 24 * Math.PI / 2; P.push(V(sx * (X - Rc) + Rc * Math.cos(a), y0, sz * (Z - Rc) + Rc * Math.sin(a))); } });
    P.push(P[0].clone());
    const seg = P.map((p, i) => (i ? p.distanceTo(P[i - 1]) : 0)), tot = seg.reduce((s, v) => s + v, 0), n = Math.round(tot / 0.1);
    let j = 1, acc = 0;
    for (let k = 0; k < n; k++) {
      const s = k * tot / n; while (acc + seg[j] < s) { acc += seg[j]; j++; }
      const t = P[j].clone().sub(P[j - 1]).normalize(), p = P[j - 1].clone().addScaledVector(t, s - acc), nr = V(-t.z, 0, t.x);
      B.put('wireBasket', u, new THREE.Matrix4().makeBasis(nr, V(0, 1, 0), t).setPosition(p));
    }
    Object.values(B.build(root)).forEach(o => { o.userData.zRef = Z; });                    // 拆解時以中心線為準沿 z 拉開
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
          const x0 = px + dx, x1 = rx + dx, yc = yt + 0.62 + k * 0.4;                                  // 雙併時兩組接頭上下錯開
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
          const c = new THREE.CubicBezierCurve3(K.V(x0, yc, z), K.V(x0, yc - 0.25, z), K.V(x1, yIn + 0.22, z), K.V(x1, yIn, z));
          B.geo('wsRubber', K.sweep(null, r, { curve: { c, n: 14 }, seg: 12 }));
        });
      });
      B.build(g);
    }));
  },
});
