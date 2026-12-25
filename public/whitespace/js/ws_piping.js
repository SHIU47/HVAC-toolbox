// TCS 主管 / 分支 / 軟管 + CDU 接管 + 一次側立管（取代 buildTCS / buildRackManifolds 的呼叫）
Object.assign(DTC, {
  buildTCSV2() {
    const K = WSKit, L = this.VR_LAYOUT, T = L.tcs, R = L.rack, C = L.cdu, RS = L.riser, M = L.manifold, RM = L.room, r = T.headerR, rb = T.branchR, bend = 0.19;
    if (!this.materials.steelFrame) this.materials.steelFrame = new THREE.MeshStandardMaterial({ color: 0xcbd3da, metalness: 0.7, roughness: 0.35 });
    const root = this.layers.tcs, unit = () => { const g = new THREE.Group(); g.userData.spreadUnit = true; root.add(g); return g; };
    const Y = [0, 1, 0], X = [1, 0, 0];

    // ── A. 落地耐震門架 ──（柱位落在櫃與櫃的接縫上，不擋機櫃後方維護面）
    const F = new K.Batch(), tw = 0.06;
    T.postXs.forEach(x => {
      [-1, 1].forEach(s => {
        const z = s * T.postZ; F.box('steelFrame', tw, T.frameTopY, tw, x, T.frameTopY / 2, z).box('steelFrame', 0.16, 0.014, 0.16, x, 0.007, z);
        [-1, 1].forEach(a => { [-1, 1].forEach(b => F.cyl('wsZinc', 0.008, 0.045, x + a * 0.06, 0.03, z + b * 0.06, 'y', 6)); F.box('steelFrame', 0.008, 0.08, 0.045, x + a * 0.012, 0.05, z - s * 0.05); });
        F.box('steelFrame', 0.04, 0.34, 0.03, x, T.frameTopY - 0.19, z - s * 0.125, s * 0.79);       // 隅撐
      });
      F.box('steelFrame', tw, 0.08, T.postZ * 2 + tw, x, T.frameTopY - 0.04, 0);
    });
    // 沿 x 向繫材（抗縱向地震力）
    [-1, 1].forEach(s => F.box('steelFrame', T.postXs[T.postXs.length - 1] - T.postXs[0], 0.04, 0.04, (T.postXs[0] + T.postXs[T.postXs.length - 1]) / 2, T.frameTopY - 0.1, s * T.postZ));
    F.build(root);

    // ── B. 每列：CDU → 主管（一條連續管）──
    const rows = [{ k: 'B', s: 1, cz: C.zA, cdu: 'A' }, { k: 'A', s: -1, cz: C.zB, cdu: 'B' }], P = C.ports;
    rows.forEach(row => {
      const g = unit(), B = new K.Batch(), s = row.s, f = [0, 0, s], zS = T.supplyZ[row.k], zR = T.returnZ[row.k], hy = T.headerY, xe = T.headerXHalf, zo = row.cz + s * P.tcs.z;
      const xsup = C.x + P.tcs.xS, xret = C.x + P.tcs.xR;
      B.pipe('wsBlue', [[xsup, C.h + 0.02, zo], [xsup, hy, zo], [xsup, hy, zS], [xe, hy, zS]], r, { bend, flow: true });
      B.pipe('wsRed', [[xe, hy, zR], [xret, hy, zR], [xret, hy, zo], [xret, C.h + 0.02, zo]], r, { bend, flow: true });
      [[xsup, zS, 'wsBlue'], [xret, zR, 'wsRed']].forEach(([x, z], i) => {
        K.put(B, 'flange', [x, C.h + 0.03, zo], Y, r); K.put(B, 'butterfly', [x, C.h + 0.20, zo], Y, r, f);
        K.put(B, 'gauge', [x, C.h + 0.36, zo], Y, r, [i ? -0.7 : 0.7, 0, s]); K.put(B, 'sensor', [x, C.h + 0.45, zo], Y, r, [i ? -0.6 : 0.6, 0, s]);
        // 主管：溝槽接頭（避開分支）、管托、末端盲法蘭 + 排氣/洩水
        [-3.45, -2.17, 2.17].forEach(cx => K.put(B, 'coupling', [cx, hy, z], X, r));
        K.put(B, 'flange', [xe, hy, z], X, r); B.cyl('wsSteel', r * 1.72, 0.02, xe + 0.021, hy, z, 'x', 28);
        K.put(B, 'aav', [xe - 0.14, hy, z], X, r, [0, 1, 0]);
        B.cyl('wsSteel', 0.012, 0.07, xe - 0.14, hy - r - 0.03, z, 'y', 8); K.put(B, 'ball', [xe - 0.14, hy - r - 0.085, z], Y, 0.013, f);
        T.postXs.forEach(x => { K.put(B, 'ubolt', [x, hy, z], X, r); B.box('steelFrame', 0.05, hy - r - T.frameTopY, 0.1, x, (T.frameTopY + hy - r) / 2, z); });
      });
      // 端牆穿越：套管 + 防火填縫
      [zS, zR].forEach(z => B.cyl('wsZinc', r * 1.32, 0.07, -L.containment.halfW, hy, z, 'x', 24).cyl('wsRed', r * 1.28, 0.074, -L.containment.halfW, hy, z, 'x', 24));
      K.plate(g, 'tS' + row.k, ['TCS 供水 45°C', `DN125 ‧ Row ${row.k}`], 0.34, [-1.24 - 0.0, hy, zS + s * (r + 0.004)], s > 0 ? 0 : Math.PI, { bg: '#0b3d7a', fg: '#ffffff' });
      K.plate(g, 'tR' + row.k, ['TCS 回水 57°C', `DN125 ‧ Row ${row.k}`], 0.34, [-1.24, hy, zR - s * (r + 0.004)], s > 0 ? Math.PI : 0, { bg: '#7a1515', fg: '#ffffff' });
      B.build(g);

      // ── C. 分支：焊接支管座 → 球閥 → (回水加平衡閥) → DN50 軟管 → 櫃內歧管 ──
      const y0 = hy - r, yv = y0 - 0.085, yh = y0 - 0.24, zm = s * M.z;
      const drop = new K.Batch();                       // 以 x=0 為櫃中心建一次，六櫃共用
      [[-M.xOffset, zS, 0], [M.xOffset, zR, 1]].forEach(([dx, z, ret]) => {
        drop.cyl(ret ? 'wsRed' : 'wsBlue', rb * 1.35, 0.03, dx, y0 - 0.002, z, 'y', 18, rb * 1.05).cyl('wsSteel', rb, y0 - yh, dx, (y0 + yh) / 2, z, 'y', 16);
        K.put(drop, 'ball', [dx, yv, z], Y, rb * 0.86, ret ? [0, 0, -s] : f);
        if (ret) drop.cyl('wsBrass', rb * 1.4, 0.05, dx, yh + 0.065, z, 'y', 18).cyl('wsBlack', 0.016, 0.04, dx, yh + 0.065, z - s * 0.055, 'z', 12);
        drop.cyl('wsSteel', rb * 1.45, 0.035, dx, yh + 0.005, z, 'y', 6).tor(ret ? 'wsRed' : 'wsBlue', rb * 1.18, 0.005, dx, yh - 0.045, z);
        const c = new THREE.CubicBezierCurve3(K.V(dx, yh, z), K.V(dx, yh - 0.55, z), K.V(dx, M.portY, zm - s * 0.42), K.V(dx, M.portY, zm - s * 0.005));
        if (ret) { const q = c; drop.geo('wsHoseR', K.sweep(null, rb * 1.08, { curve: { c: q, n: 22 }, seg: 14 })); } else drop.geo('wsHoseB', K.sweep(null, rb * 1.08, { curve: { c, n: 22 }, seg: 14 }));
        drop.cyl('wsSteel', rb * 1.3, 0.05, dx, M.portY, zm - s * 0.03, 'z', 18).cyl('wsSteel', rb * 1.5, 0.018, dx, M.portY, zm - s * 0.012, 'z', 6).tor(ret ? 'wsRed' : 'wsBlue', rb * 1.18, 0.006, dx, M.portY, zm - s * 0.07, 'z');
      });
      const geos = drop.geos();
      R.gpuIndices.forEach(i => { const u = unit(); u.position.x = R.xs[i]; Object.entries(geos).forEach(([k, q]) => { const m = new THREE.Mesh(q, this.materials[k]); m.castShadow = m.receiveShadow = true; u.add(m); }); });

      // ── D. 一次側立管：CDU 頂 → 上彎 → 穿牆接廠務主管 ──
      const gr = unit(), D = new K.Batch(), xp = C.x + P.fws.x, xw = -RM.ceilW / 2 - 0.02, ye = RS.elbowY, rr = RS.pipeR;
      [['wsFwsS', P.fws.zS, 0], ['wsFwsR', P.fws.zR, 1]].forEach(([mk, pz, ret]) => {
        const z = row.cz + s * pz, pts = [[xp, C.h + 0.02, z], [xp, ye, z], [xw, ye, z]];
        D.pipe(mk, ret ? pts : pts.slice().reverse(), rr, { bend, flow: true });
        K.put(D, 'flange', [xp, C.h + 0.03, z], Y, rr); K.put(D, 'butterfly', [xp, C.h + 0.36, z], Y, rr, [-1, 0, 0]);
        K.put(D, 'gauge', [xp, C.h + 0.62, z], Y, rr, [-1, 0, 0]); K.put(D, 'sensor', [xp, C.h + 0.74, z], Y, rr, [-1, 0, 0]); K.put(D, 'coupling', [xp, C.h + 1.0, z], Y, rr); K.put(D, 'coupling', [-6.1, ye, z], X, rr);
        K.put(D, 'aav', [xp - 0.34, ye, z], X, rr, [0, 1, 0]);
        [-6.45, -7.35].forEach(x => { D.tor('wsZinc', rr + 0.008, 0.006, x, ye, z, 'x').cyl('wsZinc', 0.006, RM.ceilingY - ye - rr, x, (RM.ceilingY + ye + rr) / 2, z, 'y', 8).box('wsZinc', 0.1, 0.01, 0.06, x, RM.ceilingY - 0.006, z); });
        D.cyl('wsZinc', rr * 1.5, 0.05, -RM.ceilW / 2 + 0.02, ye, z, 'x', 24);
        K.plate(gr, 'f' + ret, [ret ? 'FWS 回水 52°C' : 'FWS 供水 40°C', 'DN125 廠務冷卻水'], 0.36, [-6.8, ye, z + s * (rr + 0.004)], s > 0 ? 0 : Math.PI, { bg: ret ? '#8a4210' : '#0d5e54', fg: '#ffffff' });
      });
      D.build(gr);
    });
  },
});
