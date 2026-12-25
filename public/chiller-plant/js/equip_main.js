// ═══════════════════════════════════════════════════════════════════
// 主設備模型：水冷離心冰機、立式中開雙吸泵、V 型乾冷器
// 每個建構函式回傳 { group, nozzles:{名稱:{p,d,dn}}, select }
// 同規格設備的機體用 PlantParts.template 只建一次，編號銘牌各台另貼
// ═══════════════════════════════════════════════════════════════════
const EquipMain = (() => {
  const { V3 } = PlantKit, K = PlantParts, m = K.m, std = K.std;
  const { add, box, rbox, drum, cyl, lathe, torus, tube, hose, bolt, boltRing, label } = K;
  const PM = [-1, 1], TAU = Math.PI * 2;

  function finish(kit, group, nozzlesLocal, selectSize, selectPos, userData) {
    K.bake(group);                    // 合併銘牌 (機體範本已合併，會略過)
    group.userData.raw = true;
    kit.root.add(group);
    group.updateMatrixWorld(true);
    const nozzles = {};
    const q = new THREE.Quaternion(); group.getWorldQuaternion(q);
    Object.entries(nozzlesLocal).forEach(([k, n]) => {
      nozzles[k] = {
        p: group.localToWorld(V3(...n.p)),
        d: V3(...n.d).applyQuaternion(q).normalize(),
        dn: n.dn,
      };
    });
    const sel = new THREE.Mesh(new THREE.BoxGeometry(...selectSize), new THREE.MeshBasicMaterial({ visible: false }));
    sel.position.set(...selectPos);
    sel.userData = userData;
    group.add(sel);
    group.updateMatrixWorld(true);
    return { group, nozzles, select: sel };
  }
  function worldBox(group, min, max) {
    const b = new THREE.Box3(V3(...min), V3(...max));
    return b.applyMatrix4(group.matrixWorld);
  }
  // 設備接管短管 (含焊頸)：由 a 沿軸向長 l，d=±1
  function stub(p, r, l, mat, x, y, z, axis, d = 1) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.set(axis === 'z' ? d * Math.PI / 2 : 0, 0, axis === 'x' ? -d * Math.PI / 2 : 0); p.add(g);
    lathe(g, [[r * 1.16, 0], [r * 1.05, 0.018], [r, 0.03], [r, l - 0.07], [r + 0.012, l - 0.03], [r + 0.012, l]], mat, 0, 0, 0, null, 36);
  }

  // ────────────────────────────────────────────────────────────────
  // 水冷離心式冰機 (800 RT)：蒸發器/冷凝器並列，壓縮機+馬達置頂
  // 局部座標：殼管軸向 = x，水室/接管在 -x 端 (2-pass)，蒸發器在 -z 側
  // ────────────────────────────────────────────────────────────────
  const CH = { L: 4.0, R: 0.55, YC: 0.95, ZE: -0.6, ZC: 0.6, CY: 2.15 };
  function chillerBody(g) {
    const { L, R, YC, ZE, ZC, CY } = CH, top = YC + R;
    const paint = std('chPaint', 0xb9c3cf, 0.35, 0.42), wbox = std('chWB', 0x4d6484, 0.4, 0.42), comp = std('chComp', 0x5b6a80, 0.45, 0.4), motor = std('chMotor', 0x37599a, 0.4, 0.38), frame = std('chFrame', 0x33415a, 0.45, 0.45);
    const foam = m.foam(), st = m.steel(), cu = m.copper(), br = m.brass(), bk = m.black(), alu = m.alu();
    // ── 殼體 ──
    drum(g, R + 0.04, L, foam, 0, YC, ZE, 'x', { s: 56 });                        // 蒸發器 (閉孔發泡保溫)
    for (let i = 0; i < 6; i++) { const x = -1.7 + i * 0.68; lathe(g, [[R + 0.041, -0.014], [R + 0.044, -0.012], [R + 0.044, 0.012], [R + 0.041, 0.014]], alu, x, YC, ZE, 'x', 56, false); rbox(g, 0.04, 0.05, 0.014, st, x, YC + 0.12, ZE - R - 0.042, 0.003, false); }
    drum(g, R, L, paint, 0, YC, ZC, 'x', { s: 56 });                              // 冷凝器
    [-1.2, 0, 1.2].forEach(x => torus(g, R, 0.006, paint, x, YC, ZC, 'x', 56));   // 環向焊道
    [ZE, ZC].forEach((z, k) => {
      // 管板 (下緣延伸成支腳)、底座、防振墊、調整螺栓
      PM.forEach(s => {
        const x = s * L / 2; drum(g, R + 0.075, 0.055, frame, x, YC, z, 'x', { s: 56 });
        K.slab(g, [[-0.42, 0.09], [0.42, 0.09], [0.5, 0.62], [-0.5, 0.62]], 0.045, frame, x, 0, z).rotation.y = Math.PI / 2;
        [-0.24, 0.24].forEach(o => { lathe(g, [[0.055, -0.026], [0.07, -0.026], [0.07, 0.026], [0.055, 0.026]], frame, x, 0.3, z + o, 'x', 20, false); cyl(g, 0.056, 0.048, m.hole(), x, 0.3, z + o, 'x', 20); });
        rbox(g, 0.26, 0.03, 0.98, frame, x, 0.095, z, 0.006); rbox(g, 0.24, 0.045, 0.92, m.rubber(), x, 0.057, z, 0.004); rbox(g, 0.3, 0.034, 1.02, st, x, 0.017, z, 0.004);
        PM.forEach(a => [-0.38, 0.38].forEach(o => { cyl(g, 0.012, 0.13, m.bolt(), x + a * 0.095, 0.1, z + o, null, 10); bolt(g, x + a * 0.095, 0.122, z + o, null, 0.022); }));
      });
      // 西側水室 (接管側)：法蘭 + 蓋板 + 分程隔板線 + 吊耳
      const xw = -L / 2;
      lathe(g, [[R + 0.02, 0], [R + 0.02, 0.27], [R + 0.075, 0.285], [R + 0.075, 0.318]], wbox, xw - 0.026, YC, z, null, 56).rotation.z = Math.PI / 2;
      drum(g, R + 0.075, 0.042, wbox, xw - 0.349, YC, z, 'x', { s: 56 }); boltRing(g, xw - 0.376, YC, z, R + 0.045, 28, 'x', 0.017); boltRing(g, xw - 0.318, YC, z, R + 0.045, 28, 'x', 0.017);
      boltRing(g, xw - 0.036, YC, z, R + 0.045, 28, 'x', 0.016);
      rbox(g, 0.012, 0.05, R * 1.84, wbox, xw - 0.374, YC, z, 0.004, false);                                                  // 2-pass 隔板位置
      torus(g, 0.045, 0.014, st, xw - 0.35, YC + R + 0.11, z, 'x', 18);
      // 排氣 / 排水考克
      PM.forEach(s => { const y = YC + s * (R - 0.12); cyl(g, 0.014, 0.06, br, xw - 0.39, y, z + 0.2, 'x', 10); drum(g, 0.02, 0.035, br, xw - 0.43, y, z + 0.2, 'x', { s: 6, sh: false }); box(g, 0.008, 0.05, 0.012, m.red(), xw - 0.43, y + 0.03, z + 0.2, false); });
      // 鉸鏈吊臂 (開蓋清管)
      const zs = k ? 1 : -1; cyl(g, 0.024, 0.5, st, xw - 0.18, YC, z + zs * (R + 0.09), null, 14); PM.forEach(s => { rbox(g, 0.2, 0.05, 0.07, st, xw - 0.26, YC + s * 0.2, z + zs * (R + 0.075), 0.006, false); });
      // 東側回流水室 (碟形)
      const xe = L / 2; lathe(g, [[R + 0.075, 0], [R + 0.075, 0.032], [R + 0.02, 0.046], [R * 1.0, 0.07], [R * 0.9, 0.13], [R * 0.72, 0.18], [R * 0.46, 0.215], [R * 0.2, 0.232], [0, 0.236]], wbox, xe + 0.028, YC, z, 'x', 56);
      boltRing(g, xe + 0.068, YC, z, R + 0.048, 28, 'x', 0.017); torus(g, 0.045, 0.014, st, xe + 0.045, YC + R + 0.11, z, 'x', 18);
      PM.forEach(s => { cyl(g, 0.013, 0.06, br, xe + 0.23, YC + s * 0.34, z, 'x', 10); drum(g, 0.02, 0.03, br, xe + 0.262, YC + s * 0.34, z, 'x', { s: 6, sh: false }); });
      // 雙聯洩壓閥 (三通切換 + 兩只安全閥)
      const xr = k ? 0.95 : 1.25; drum(g, 0.05, 0.03, st, xr, top + 0.045, z, null, { s: 20 }); cyl(g, 0.022, 0.12, cu, xr, top + 0.1, z, null, 12, true); rbox(g, 0.07, 0.05, 0.05, br, xr, top + 0.17, z, 0.006, false); cyl(g, 0.008, 0.06, st, xr, top + 0.17, z - 0.05, 'z', 8);
      PM.forEach(s => { cyl(g, 0.014, 0.05, br, xr + s * 0.05, top + 0.17, z, 'x', 10); lathe(g, [[0.012, 0], [0.024, 0.012], [0.024, 0.045], [0.018, 0.055], [0.018, 0.11], [0.022, 0.115], [0.022, 0.135], [0.008, 0.142]], br, xr + s * 0.075, top + 0.165, z, null, 14); drum(g, 0.02, 0.02, m.red(), xr + s * 0.075, top + 0.312, z, null, { s: 14, sh: false }); cyl(g, 0.012, 0.05, br, xr + s * 0.075, top + 0.2, z + 0.04, 'z', 10); });
      // 壓力/溫度感測器 + 線
      const xs = 0.2; cyl(g, 0.012, 0.05, br, xs, top + 0.05, z, null, 8); drum(g, 0.016, 0.055, bk, xs, top + 0.1, z, null, { s: 12, sh: false });
    });
    // 視液鏡：蒸發器正面、冷凝器端
    [[-0.75, ZE - R - 0.04, -1], [-0.45, ZE - R - 0.04, -1]].forEach(([x, z, s]) => { drum(g, 0.055, 0.03, br, x, YC, z + s * 0.012, 'z', { s: 24, sh: false }); drum(g, 0.036, 0.034, m.glass(), x, YC, z + s * 0.012, 'z', { s: 20, sh: false }); boltRing(g, x, YC, z + s * 0.029, 0.045, 8, 'z', 0.005); });
    rbox(g, L - 0.06, 0.1, 0.09, frame, 0, 0.5, 0, 0.008);                                                                             // 兩殼間繫樑
    // ── 液管：冷凝器底 → 隔離閥 → 過濾乾燥器 → 膨脹閥 → 蒸發器底 ──
    const xl = 0.9, yl = 0.245; tube(g, [[xl, 0.43, ZC], [xl, yl, ZC], [xl, yl, ZE], [xl, 0.4, ZE]], 0.048, cu, 0.11);
    [ZC, ZE].forEach(z => lathe(g, [[0.085, 0], [0.062, 0.03], [0.05, 0.05]], cu, xl, 0.42, z, null, 20, false).rotation.x = Math.PI);
    drum(g, 0.085, 0.24, std('drier', 0x2c6fa8, 0.3, 0.4), xl, yl, 0.24, 'z', { b: 0.025, s: 24 }); label(g, 'FILTER DRIER', 0.18, 0.04, xl + 0.0865, yl, 0.24, { rotY: Math.PI / 2, bg: '#e2e8f0' });
    rbox(g, 0.13, 0.12, 0.12, br, xl, yl, -0.1, 0.02); drum(g, 0.045, 0.12, bk, xl, yl + 0.11, -0.1, null, { s: 20 }); drum(g, 0.05, 0.02, std('exvCap', 0x2563eb, 0.2, 0.4), xl, yl + 0.175, -0.1, null, { s: 20, sh: false });
    PM.forEach(s => { drum(g, 0.062, 0.02, br, xl, yl, -0.1 + s * 0.075, 'z', { s: 6, sh: false }); });
    [0.45, -0.34].forEach(z => { drum(g, 0.066, 0.09, br, xl, yl, z, 'z', { s: 20 }); cyl(g, 0.012, 0.09, st, xl, yl + 0.08, z, null, 8); rbox(g, 0.15, 0.012, 0.024, m.red(), xl + 0.05, yl + 0.125, z, 0.004, false); });
    // 冷媒充填閥
    cyl(g, 0.014, 0.1, cu, -1.2, 0.36, ZC, null, 8); drum(g, 0.022, 0.05, br, -1.2, 0.3, ZC, null, { s: 6, sh: false }); cyl(g, 0.02, 0.012, m.red(), -1.2, 0.3, ZC + 0.04, 'z', 12);

    // ── 壓縮機傳動線底座：兩側縱樑 + 橫樑 + 殼頂鞍座 ──
    const yb = top + 0.12; [-0.34, 0.34].forEach(z => { rbox(g, 2.1, 0.022, 0.15, frame, -0.25, yb + 0.066, z, 0.004); rbox(g, 2.1, 0.022, 0.15, frame, -0.25, yb - 0.066, z, 0.004); box(g, 2.1, 0.11, 0.016, frame, -0.25, yb, z); });
    [-1.25, -0.55, 0.1, 0.75].forEach(x => { rbox(g, 0.09, 0.12, 0.62, frame, x, yb, 0, 0.005); PM.forEach(s => { K.slab(g, [[-0.1, 0], [0.1, 0], [0.1, -0.13], [0.03, -0.2], [-0.1, -0.09]].map(([a, b]) => [a * s, b]), 0.05, frame, x, yb - 0.07, s * 0.4).rotation.y = -Math.PI / 2; bolt(g, x, yb + 0.083, s * 0.34, null, 0.016); }); });
    // ── 離心壓縮機 ──
    // 進口導葉箱 (PRV) + 作動器連桿
    lathe(g, [[0.18, 0], [0.25, 0], [0.25, 0.03], [0.2, 0.045], [0.21, 0.12], [0.27, 0.19], [0.3, 0.195], [0.3, 0.225]], comp, -1.245, CY, 0, 'x', 48);
    boltRing(g, -1.25, CY, 0, 0.222, 12, 'x', 0.013); boltRing(g, -1.035, CY, 0, 0.283, 16, 'x', 0.012);
    rbox(g, 0.15, 0.13, 0.13, std('igv', 0xe9a21a, 0.25, 0.42), -1.13, CY + 0.36, 0.0, 0.015); drum(g, 0.03, 0.05, bk, -1.13, CY + 0.36, 0.09, 'z', { s: 16, sh: false }); rbox(g, 0.022, 0.16, 0.012, st, -1.13, CY + 0.29, 0.115, 0.003, false); cyl(g, 0.008, 0.16, st, -1.13, CY + 0.21, 0.03, 'z', 8); rbox(g, 0.09, 0.1, 0.03, st, -1.13, CY + 0.27, 0, 0.004, false);
    // 蝸殼 (截面漸擴，頂部切線朝冷凝器側) + 前後蓋
    const RcS = 0.36, rD = 0.14; K.scroll(g, RcS, 0.055, rD, comp, [-0.86, CY, 0], [0, 1, 0], [0, 0, 1]);
    lathe(g, [[0.2, -0.19], [0.29, -0.18], [0.29, -0.13], [0.37, -0.09], [0.37, 0.09], [0.32, 0.13], [0.32, 0.2]], comp, -0.86, CY, 0, 'x', 48); boltRing(g, -1.0, CY, 0, 0.255, 14, 'x', 0.012);
    // 排氣管：蝸殼出口水平 → 冷凝器頂 (止回閥 + 法蘭)
    const yd = CY + RcS, zd = 0.7; tube(g, [[-0.86, yd, 0], [-0.86, yd, zd], [-0.86, top - 0.06, zd]], rD, comp, 0.22);
    const fl = (r, x, y, z, ax, n = 12) => { PM.forEach(s => drum(g, r, 0.026, st, x + (ax === 'x' ? s * 0.0145 : 0), y + (ax === 'y' ? s * 0.0145 : 0), z + (ax === 'z' ? s * 0.0145 : 0), ax, { s: 40 })); PM.forEach(s => boltRing(g, x + (ax === 'x' ? s * 0.034 : 0), y + (ax === 'y' ? s * 0.034 : 0), z + (ax === 'z' ? s * 0.034 : 0), r - 0.028, n, ax, 0.013)); };
    fl(0.21, -0.86, yd, 0.24, 'z'); fl(0.21, -0.86, 1.86, zd, 'y'); lathe(g, [[0.23, 0], [0.17, 0.03], [rD, 0.09]], comp, -0.86, top - 0.03, zd, null, 36, false);
    cyl(g, 0.008, 0.1, cu, -0.86, yd + rD + 0.03, 0.42, null, 8); drum(g, 0.015, 0.05, bk, -0.86, yd + rD + 0.09, 0.42, null, { s: 12, sh: false });
    // 吸氣管 (保溫)：蒸發器頂 → 上升 → 轉 +z → 轉 +x 進導葉箱
    tube(g, [[-1.65, top, ZE], [-1.65, CY, ZE], [-1.65, CY, 0], [-1.25, CY, 0]], 0.178, foam, 0.27); lathe(g, [[0.27, 0], [0.21, 0.03], [0.178, 0.09]], foam, -1.65, top + 0.015, ZE, null, 40, false); fl(0.25, -1.65, top + 0.16, ZE, 'y', 14); drum(g, 0.25, 0.024, st, -1.262, CY, 0, 'x', { s: 40 });
    // 增速齒輪箱 / 軸承箱
    lathe(g, [[0.32, 0], [0.34, 0], [0.34, 0.03], [0.3, 0.05], [0.31, 0.16], [0.385, 0.2], [0.41, 0.2], [0.41, 0.235]], comp, -0.665, CY, 0, 'x', 48); boltRing(g, -0.625, CY, 0, 0.325, 16, 'x', 0.012); boltRing(g, -0.475, CY, 0, 0.395, 20, 'x', 0.012);
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, o = rbox(g, 0.12, 0.05, 0.016, comp, -0.55, CY + Math.cos(a) * 0.33, Math.sin(a) * 0.33, 0.003, false); o.rotation.x = a; }
    // 半密閉馬達 (冷媒冷卻)：定子殼 + 端罩 + 軸向補強肋
    lathe(g, [[0.41, 0], [0.41, 0.035], [0.365, 0.05], [0.365, 0.92], [0.41, 0.935], [0.41, 0.965]], motor, -0.43, CY, 0, 'x', 56);
    for (let i = 0; i < 16; i++) { const a = (i + 0.5) / 16 * TAU; if (Math.cos(a) > 0.9) continue; const o = rbox(g, 0.86, 0.035, 0.014, motor, 0.055, CY + Math.cos(a) * 0.375, Math.sin(a) * 0.375, 0.004, false); o.rotation.x = a; }
    lathe(g, [[0.41, 0], [0.41, 0.03], [0.36, 0.045], [0.33, 0.1], [0.24, 0.145], [0.12, 0.165], [0, 0.17]], comp, 0.536, CY, 0, 'x', 56); boltRing(g, 0.575, CY, 0, 0.388, 20, 'x', 0.013); boltRing(g, -0.385, CY, 0, 0.388, 20, 'x', 0.012);
    drum(g, 0.07, 0.03, st, 0.71, CY, 0, 'x', { s: 24, sh: false }); boltRing(g, 0.728, CY, 0, 0.052, 6, 'x', 0.007);
    [-0.25, 0.36].forEach(x => PM.forEach(s => { K.slab(g, [[-0.13, 0], [0.13, 0], [0.09, 0.2], [-0.02, 0.24], [-0.13, 0.1]].map(([a, b]) => [a * s, b]), 0.06, frame, x, yb + 0.076, s * 0.28).rotation.y = -Math.PI / 2; bolt(g, x, yb + 0.09, s * 0.37, null, 0.015); }));
    K.eyebolt(g, 0.42, CY + 0.36, 0, 0.045); K.eyebolt(g, -0.86, CY + RcS + 0.13, -0.05, 0.045);
    // 馬達接線盒 + 電力導管 → VSD
    rbox(g, 0.4, 0.05, 0.3, motor, 0.08, CY + 0.38, 0, 0.008); rbox(g, 0.42, 0.24, 0.34, frame, 0.08, CY + 0.52, 0, 0.014); rbox(g, 0.44, 0.02, 0.36, frame, 0.08, CY + 0.645, 0, 0.006); PM.forEach(a => PM.forEach(b => bolt(g, 0.08 + a * 0.19, CY + 0.66, b * 0.15, null, 0.009))); label(g, '⚡ 高壓危險', 0.2, 0.06, 0.08, CY + 0.52, -0.172, { bg: '#facc15', rotY: Math.PI });
    [-0.1, 0, 0.1].forEach(o => { drum(g, 0.04, 0.03, br, 0.08 + o, CY + 0.51, 0.182, 'z', { s: 6, sh: false }); hose(g, [[0.08 + o, CY + 0.51, 0.19], [0.1 + o, CY + 0.52, 0.42], [0.2 + o, CY + 0.4, 0.98], [0.3 + o, CY + 0.06, 1.38], [0.32 + o, 1.93, 1.46]], 0.028, bk, 30); drum(g, 0.04, 0.03, br, 0.32 + o, 1.935, 1.46, null, { s: 6, sh: false }); });
    // 馬達冷媒冷卻管 + 電磁閥
    tube(g, [[0.45, 1.36, ZC - 0.34], [0.45, 1.74, 0.42], [0.45, 1.98, 0.42], [0.45, 1.98, 0.3]], 0.016, cu, 0.05); rbox(g, 0.05, 0.05, 0.05, br, 0.45, 1.83, 0.42, 0.006, false); drum(g, 0.026, 0.05, bk, 0.45, 1.83, 0.47, 'z', { s: 16, sh: false });
    // ── 油系統：油槽 + 沉水式油泵 + 雙聯過濾器 + 油冷卻器 (蒸發器側) ──
    const yo = yb + 0.23, zo = -0.36; drum(g, 0.135, 0.62, frame, 0.36, yo, zo - 0.02, 'x', { b: 0.03, s: 32 }); drum(g, 0.15, 0.025, st, 0.05, yo, zo - 0.02, 'x', { s: 32, sh: false }); boltRing(g, 0.032, yo, zo - 0.02, 0.135, 10, 'x', 0.009);
    drum(g, 0.06, 0.16, bk, 0.75, yo, zo - 0.02, 'x', { s: 24 }); drum(g, 0.028, 0.02, m.glass(), 0.2, yo - 0.01, zo - 0.156, 'z', { s: 18, sh: false }); torus(g, 0.03, 0.007, br, 0.2, yo - 0.01, zo - 0.158, 'z', 18); label(g, 'OIL SUMP', 0.16, 0.045, 0.4, yo + 0.02, zo - 0.157, { bg: '#f59e0b', rotY: Math.PI });
    [-0.16, -0.36].forEach(x => { drum(g, 0.055, 0.19, std('filt', 0xd97706, 0.2, 0.42), x, yb + 0.175, zo - 0.03, null, { b: 0.012, s: 22 }); drum(g, 0.062, 0.03, st, x, yb + 0.285, zo - 0.03, null, { s: 22, sh: false }); });
    tube(g, [[0.1, yo + 0.12, zo], [0.1, yb + 0.36, zo + 0.0], [-0.36, yb + 0.36, zo], [-0.36, yb + 0.29, zo]], 0.013, cu, 0.04); tube(g, [[-0.16, yb + 0.29, zo - 0.03], [-0.16, yb + 0.33, zo - 0.03], [-0.55, yb + 0.33, zo - 0.03], [-0.55, CY - 0.05, -0.31]], 0.013, cu, 0.03);
    tube(g, [[-0.55, CY - 0.31, 0], [-0.55, yb + 0.12, 0], [0.15, yb + 0.12, -0.2], [0.15, yo - 0.05, zo + 0.08]], 0.02, cu, 0.05);
    // 錶板：吸/排/油壓
    rbox(g, 0.5, 0.2, 0.012, alu, -0.62, CY + 0.68, -0.2, 0.004); PM.forEach(s => cyl(g, 0.01, 0.3, st, -0.62 + s * 0.2, CY + 0.47, -0.19, null, 8)); const gp = new THREE.Group(); gp.position.set(-0.62, CY + 0.68, -0.206); gp.rotation.y = Math.PI; g.add(gp);
    [-0.15, 0, 0.15].forEach(x => K.dial(gp, 0.058, x, 0.012, 0.018)); ['油壓', '排氣', '吸氣'].forEach((t, i) => label(gp, t, 0.07, 0.024, -0.15 + i * 0.15, -0.075, 0.0065, { bg: '#1f2937', fg: '#ffffff' })); [-0.15, 0, 0.15].forEach((x, i) => hose(g, [[-0.62 + x, CY + 0.62, -0.19], [-0.62 + x, CY + 0.5, -0.14], [-0.75 + i * 0.06, CY + 0.42, -0.16], [-0.8 + i * 0.12, CY + 0.36, -0.12]], 0.005, cu, 12));

    // ── 變頻啟動盤 (VSD)：背靠冷凝器 ──
    const vz = ZC + R + 0.33, vf = vz + 0.25, cab = m.cab(), vx = 0.7;
    rbox(g, 1.26, 0.18, 0.44, m.dark(), vx, 0.09, vz, 0.008); rbox(g, 1.3, 1.72, 0.48, cab, vx, 1.04, vz, 0.012); rbox(g, 1.32, 0.025, 0.5, cab, vx, 1.91, vz, 0.006);
    PM.forEach(s => { const x = vx + s * 0.323; rbox(g, 0.632, 1.62, 0.02, cab, x, 1.04, vf - 0.002, 0.006); K.louver(g, 0.44, 0.2, x, 0.4, vf + 0.008, cab); [-0.6, 0, 0.6].forEach(y => K.hinge(g, vx + s * 0.642, 1.04 + y, vf + 0.006)); K.handle(g, vx + s * 0.045, 1.02, vf + 0.008); [-0.76, 0.76].forEach(y => PM.forEach(t => bolt(g, x + t * 0.28, 1.04 + y, vf + 0.012, 'z', 0.007))); });
    label(g, 'VARIABLE SPEED DRIVE\n480 V · 3φ · 60 Hz', 0.4, 0.1, vx - 0.33, 1.72, vf + 0.0095, { bg: '#10233f', fg: '#ffffff', sub: '#7dd3fc' }); label(g, '⚠ 高壓危險\n斷電 5 分鐘後始可開門', 0.24, 0.1, vx + 0.33, 1.5, vf + 0.0095, { bg: '#facc15', fg: '#111827' });
    rbox(g, 0.2, 0.13, 0.014, bk, vx + 0.33, 1.7, vf + 0.014, 0.005, false); box(g, 0.15, 0.07, 0.002, std('lcd', 0x3a8f6a, 0, 0.25), vx + 0.33, 1.71, vf + 0.022, false); [m.green(), m.yellow(), m.red()].forEach((c, i) => { drum(g, 0.017, 0.01, alu, vx - 0.43 + i * 0.08, 1.58, vf + 0.012, 'z', { s: 16, sh: false }); drum(g, 0.012, 0.018, c, vx - 0.43 + i * 0.08, 1.58, vf + 0.018, 'z', { s: 14, sh: false }); });
    rbox(g, 0.075, 0.12, 0.02, bk, vx - 0.12, 1.55, vf + 0.018, 0.005, false); rbox(g, 0.024, 0.1, 0.03, m.red(), vx - 0.12, 1.55, vf + 0.035, 0.005, false);   // 隔離開關
    PM.forEach(a => K.eyebolt(g, vx + a * 0.55, 1.922, vz, 0.03));
    PM.forEach(s => rbox(g, 0.05, 0.05, 0.26, frame, vx + s * 0.5, 1.2, ZC + R - 0.04, 0.005));                                   // 與冷凝器繫板
    // VSD 冷卻水管 (取自冷凝器水側)
    [[0.5, 0.012], [0.58, -0.012]].forEach(([y, k]) => { hose(g, [[vx - 0.65, y, vz], [vx - 0.85, y, vz - 0.05], [vx - 1.0, y + k, ZC + R + 0.06], [vx - 1.04, y + 0.06, ZC + 0.45]], 0.02, std('hoseR', y > 0.55 ? 0xb03a2e : 0x2c6fa8, 0, 0.6), 18); });

    // ── HMI 控制盤 (蒸發器側)：箱體 + 遮陽框 + 支臂 ──
    const hz = ZE - R - 0.16, hf = hz - 0.07, hmi = std('hmi', 0x26344c, 0.3, 0.42);
    rbox(g, 0.7, 0.9, 0.14, hmi, 0.3, 1.55, hz, 0.012); rbox(g, 0.66, 0.86, 0.012, hmi, 0.3, 1.55, hf - 0.002, 0.005);
    [[0, 0.17, 0.62, 0.02], [0, -0.17, 0.62, 0.02]].forEach(([, y, w, h]) => rbox(g, w, h, 0.02, bk, 0.3, 1.66 + y, hf - 0.012, 0.004, false)); PM.forEach(s => rbox(g, 0.02, 0.36, 0.02, bk, 0.3 + s * 0.3, 1.66, hf - 0.012, 0.004, false)); box(g, 0.58, 0.32, 0.004, bk, 0.3, 1.66, hf - 0.008, false);
    const hb = new THREE.Group(); hb.position.set(0.3, 1.55, hf - 0.008); hb.rotation.y = Math.PI; g.add(hb);          // 盤面：局部 +z 朝外
    label(hb, 'CHILLER CONTROL CENTER', 0.44, 0.045, 0, 0.375, 0.0012, { bg: '#26344c', fg: '#dbeafe' });
    drum(hb, 0.036, 0.012, m.yellow(), 0.24, -0.18, 0.006, 'z', { s: 24, sh: false }); lathe(hb, [[0.014, 0], [0.014, 0.022], [0.028, 0.03], [0.028, 0.045], [0.02, 0.05], [0, 0.051]], m.red(), 0.24, -0.18, 0.01, 'z', 24, false); label(hb, 'E-STOP', 0.08, 0.024, 0.24, -0.235, 0.0012, { bg: '#facc15' });
    [-0.24, -0.16, -0.08, 0, 0.08].forEach(x => rbox(hb, 0.05, 0.026, 0.01, alu, x, -0.29, 0.004, 0.003, false)); drum(hb, 0.02, 0.012, alu, -0.24, -0.37, 0.004, 'z', { s: 18, sh: false }); box(hb, 0.004, 0.018, 0.01, m.hole(), -0.24, -0.37, 0.008, false); K.hinge(g, 0.66, 1.85, hf + 0.004); K.hinge(g, 0.66, 1.25, hf + 0.004);
    PM.forEach(s => { rbox(g, 0.05, 0.05, 0.2, frame, 0.3 + s * 0.22, 1.2, hz + 0.16, 0.005); K.slab(g, [[0, 0], [0.14, 0], [0, -0.14]], 0.012, frame, 0.3 + s * 0.22, 1.18, hz + 0.24, false).rotation.y = Math.PI / 2; });
    rbox(g, 0.05, 1.0, 0.05, frame, 0.3, 0.6, hz + 0.02, 0.006); rbox(g, 0.2, 0.014, 0.16, frame, 0.3, 0.107, hz + 0.02, 0.004, false); rbox(g, 0.1, 0.1, 0.1, frame, 0.3, 0.05, hz + 0.02, 0.01, false);
    [0.12, 0.2, 0.28].forEach((x, i) => { drum(g, 0.018, 0.02, br, x, 2.01, hz, null, { s: 6, sh: false }); hose(g, [[x, 2.02, hz], [x, 2.12, hz + 0.08], [x + 0.06 - i * 0.12, 2.0, hz + 0.45], [x + 0.1 - i * 0.2, yb + 0.1, -0.42]], 0.011, bk, 22); });

    // ── 接管 (西側水室蓋板, 2-pass：下進上出) ──
    const wbFace = -L / 2 - 0.37;
    [[300, ZE, 'CHW'], [350, ZC, 'CW']].forEach(([dn, z, t]) => { const r = PLANT_SPEC.PIPE[dn].od / 2; [[0.66, 'IN'], [1.24, 'OUT']].forEach(([y, s]) => { stub(g, r, 0.28, wbox, wbFace, y, z, 'x', -1); label(g, `${t} ${s}`, 0.13, 0.036, wbFace - 0.004, y + (s === 'IN' ? -0.215 : 0.215), z, { rotY: -Math.PI / 2, bg: t === 'CHW' ? '#0ea5e9' : '#22c55e', fg: '#ffffff' }); cyl(g, 0.012, 0.05, br, wbFace - 0.12, y, z - r - 0.02, 'z', 8); drum(g, 0.017, 0.05, bk, wbFace - 0.12, y, z - r - 0.065, 'z', { s: 12, sh: false }); }); });
    // 原廠資料銘牌
    label(g, 'MODEL WCC-800-VSD\nR-134a · 800 RT · PED/ASME VIII', 0.34, 0.12, 1.36, 0.98, ZE - R - 0.044, { bg: '#c7ced6', rotY: Math.PI, sub: '#334155' });
  }
  function chiller(kit, { id, pos, screenTex }) {
    const { L, R, ZE, ZC } = CH, g = new THREE.Group();
    g.position.set(...pos);
    g.add(K.template('chiller', chillerBody));
    const hf = ZE - R - 0.243;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.3), new THREE.MeshBasicMaterial({ map: screenTex }));
    scr.position.set(0.3, 1.66, hf); scr.rotation.y = Math.PI; scr.userData.dyn = true; g.add(scr);
    const leds = [];
    [[0.1, 0x22c55e], [0.18, 0x22c55e], [0.26, 0xfbbf24], [0.34, 0x22c55e]].forEach(([x, c]) => {
      drum(g, 0.024, 0.01, m.alu(), x + 0.1, 1.4, hf + 0.002, 'z', { s: 18, sh: false });
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.017, 14, 10), new THREE.MeshBasicMaterial({ color: c }));
      l.position.set(x + 0.1, 1.4, hf - 0.003); l.userData.dyn = true; g.add(l); leds.push(l);
    });
    // 編號銘牌
    label(g, `${id}\nCENTRIFUGAL 800 RT · R-134a · VSD`, 1.1, 0.28, -1.0, 0.68, ZE - R - 0.062, { bg: '#0f172a', fg: '#38bdf8', sub: '#cbd5e1', rotY: Math.PI, px: 84 }).rotation.set(0, Math.PI, 0);
    rbox(g, 1.14, 0.32, 0.02, m.dark(), -1.0, 0.68, ZE - R - 0.05, 0.005); PM.forEach(s => rbox(g, 0.05, 0.05, 0.1, m.dark(), -1.0 + s * 0.4, 0.78, ZE - R + 0.005, 0.005, false));

    const ex = -L / 2 - 0.37 - 0.28;
    const nozzles = {
      CHW_In: { p: [ex, 0.66, ZE], d: [-1, 0, 0], dn: 300 },
      CHW_Out: { p: [ex, 1.24, ZE], d: [-1, 0, 0], dn: 300 },
      CW_In: { p: [ex, 0.66, ZC], d: [-1, 0, 0], dn: 350 },
      CW_Out: { p: [ex, 1.24, ZC], d: [-1, 0, 0], dn: 350 },
    };
    const res = finish(kit, g, nozzles, [5.0, 2.9, 2.6], [0, 1.45, 0.15], { type: 'Chiller', id, name: `${id} 水冷離心冰機 (800 RT)` });
    Object.values(res.nozzles).forEach(n => kit.flange(n.p.clone().addScaledVector(n.d, -0.015), n.d, n.dn));
    res.leds = leds;
    const kb = worldBox(g, [-L / 2 - 0.4, 0, -1.25], [L / 2 + 0.3, 2.95, ZC + R + 0.6]);
    kit.keepout(kb.min, kb.max, id);
    return res;
  }

  // ────────────────────────────────────────────────────────────────
  // 立式中開雙吸離心泵 (Vertical split-case, double suction)
  // 局部：泵軸 = y (馬達直立於上方)，吸入口 -x、吐出口 +x 同一中心線 (z=0)
  //       泵軸相對接管中心線偏 +z；中開面為含軸心的垂直面，前半殼朝 +z 拆卸，管路與馬達不動
  // ────────────────────────────────────────────────────────────────
  const NY = 1.0, SZ = 0.24;           // 接管中心高度、泵軸偏心
  const CHH = 0.33;                    // 泵殼半高
  const pumpDim = kW => { const mr = 0.2 + kW / 900, ml = 0.75 + kW / 300, yM = NY + CHH + 0.46, my = yM + 0.04 + ml / 2; return { mr, ml, yM, my, yF: my + ml / 2 }; };
  function pumpBody(g, { dnS, dnD, motorKW, color }) {
    const casing = std('pCase', 0x3a5b94, 0.3, 0.42), motorM = std('pMotor' + color, new THREE.Color(color).offsetHSL(0, -0.32, -0.04), 0.3, 0.42), dark = m.dark(), st = m.steel(), bt = m.bolt(), cu = m.copper(), br = m.brass(), bk = m.black();
    const PS = PLANT_SPEC.PIPE[dnS], PD = PLANT_SPEC.PIPE[dnD], { mr, ml, yM, my, yF } = pumpDim(motorKW), yC = NY + CHH, yTop = NY - CHH;
    // 基礎台 (倒角) + 型鋼底座 + 錨栓
    rbox(g, 1.3, 0.15, 1.35, m.conc(), 0, 0.075, SZ, 0.02); rbox(g, 1.02, 0.02, 1.07, std('grout', 0xa9adb3, 0, 0.9), 0, 0.155, SZ, 0.004);
    [-1, 1].forEach(s => { rbox(g, 1.0, 0.05, 0.13, dark, 0, 0.188, SZ + s * 0.46, 0.006); rbox(g, 0.13, 0.05, 0.8, dark, s * 0.43, 0.188, SZ, 0.006); }); rbox(g, 0.75, 0.014, 0.8, dark, 0, 0.18, SZ, 0.004);
    PM.forEach(a => PM.forEach(b => { const x = a * 0.43, z = SZ + b * 0.46; cyl(g, 0.012, 0.11, bt, x, 0.25, z, null, 10); drum(g, 0.03, 0.006, bt, x, 0.217, z, null, { s: 18, sh: false }); bolt(g, x, 0.232, z, null, 0.023); bolt(g, x, 0.258, z, null, 0.02); }));
    // 泵座：四隻鑄造支腳 + 頂板
    PM.forEach(a => PM.forEach(b => { const x = a * 0.3, z = SZ + b * 0.27, h = yTop - 0.24; rbox(g, 0.1, h, 0.03, casing, x, 0.21 + h / 2, z, 0.008); rbox(g, 0.03, h, 0.1, casing, x + a * 0.035, 0.21 + h / 2, z - b * 0.035, 0.008); rbox(g, 0.17, 0.028, 0.17, casing, x, 0.224, z, 0.006); bolt(g, x - a * 0.045, 0.246, z + b * 0.055, null, 0.015); }));
    rbox(g, 0.78, 0.04, 0.72, casing, 0, yTop - 0.02, SZ, 0.01); PM.forEach(a => PM.forEach(b => bolt(g, a * 0.34, yTop + 0.01, SZ + b * 0.31, null, 0.015)));

    // 泵殼：蝸殼 (截面漸擴，切線出口對準吐出口) + 中央殼 + 上下吸入室
    const rD = PD.od / 2 + 0.012, Rc = SZ, rS = PS.od / 2 + 0.012;
    K.scroll(g, Rc, 0.1, rD, casing, [0, NY, SZ], [0, 0, -1], [1, 0, 0]);
    lathe(g, [[0.17, -CHH], [0.29, -CHH], [0.3, -CHH + 0.012], [0.31, -0.24], [0.37, -0.15], [0.385, -0.08], [0.385, 0.08], [0.37, 0.15], [0.31, 0.24], [0.3, CHH - 0.012], [0.29, CHH], [0.17, CHH]], casing, 0, NY, SZ, null, 56);
    PM.forEach(s => { tube(g, [[-0.42, NY, 0], [-0.3, NY + s * 0.17, 0.05], [-0.06, NY + s * 0.19, SZ - 0.02]], 0.125, casing, 0.14); });
    const sL = 0.36, dL = 0.32;
    lathe(g, [[rS * 1.04, 0], [rS * 1.03, 0.1], [rS, 0.17], [rS - 0.01, sL - 0.03], [rS + 0.004, sL + 0.02], [rS + 0.004, sL + 0.06]], casing, -0.24, NY, 0, null, 40).rotation.z = Math.PI / 2;       // 吸入口
    lathe(g, [[rD, 0], [rD, dL + 0.17], [PD.od / 2 + 0.018, dL + 0.23], [PD.od / 2 + 0.018, dL + 0.3]], casing, 0, NY, 0, 'x', 40);                                                                     // 吐出口
    // 垂直中開法蘭 (依泵殼輪廓) + 六角螺栓 + 定位銷
    const O = [[-0.52, -0.15], [-0.43, -0.2], [-0.43, -0.33], [-0.4, -0.36], [0.4, -0.36], [0.43, -0.33], [0.43, -0.2], [0.52, -0.15], [0.52, 0.15], [0.43, 0.2], [0.43, 0.33], [0.4, 0.36], [-0.4, 0.36], [-0.43, 0.33], [-0.43, 0.2], [-0.52, 0.15]];
    [-0.019, 0.019].forEach(o => K.slab(g, O, 0.034, casing, 0, NY, SZ + o)); K.slab(g, O.map(q => [q[0] * 0.985, q[1] * 0.985]), 0.012, st, 0, NY, SZ, false);
    const bs = []; PM.forEach(a => { [-0.1, 0, 0.1].forEach(y => bs.push([a * 0.485, y])); [-0.32, -0.25, 0.25, 0.32].forEach(y => bs.push([a * 0.395, y])); [0.17, 0.28].forEach(x => PM.forEach(b => bs.push([a * x, b * 0.338]))); });
    bs.forEach(([x, y]) => { cyl(g, 0.009, 0.12, bt, x, NY + y, SZ, 'z', 8); PM.forEach(s => bolt(g, x, NY + y, SZ + s * 0.044, 'z', 0.0175)); });
    PM.forEach(a => { const o = SZ + 0.386; K.eyebolt(g, a * 0.16, NY + 0.2, SZ + 0.32, 0.026, st, 'z'); cyl(g, 0.013, 0.04, br, a * 0.12, NY - 0.02, o + 0.01, 'z', 8);});                                   // 吊耳、錶孔塞
    label(g, 'H-DSC VERTICAL SPLIT CASE', 0.3, 0.045, 0, NY + 0.035, SZ + 0.387, { bg: '#c7ced6', curve: 0.386 }); /* 轉向：蝸殼出口在 -z 側朝 +x，故前側朝 -x */ K.slab(g, [[0.07, 0.014], [-0.01, 0.014], [-0.01, 0.034], [-0.07, 0], [-0.01, -0.034], [-0.01, -0.014], [0.07, -0.014]], 0.01, m.yellow(), -0.02, NY - 0.09, SZ + 0.383, false);

    // 下軸承座、上軸承座/機械軸封壓蓋
    lathe(g, [[0.07, -0.25], [0.1, -0.24], [0.1, -0.11], [0.13, -0.1], [0.13, -0.07], [0.17, -0.06], [0.17, 0]], casing, 0, yTop - 0.03, SZ, null, 32); boltRing(g, 0, yTop - 0.107, SZ, 0.115, 6, 'y', 0.01);
    cyl(g, 0.006, 0.05, br, 0.11, yTop - 0.19, SZ, 'x', 6);
    lathe(g, [[0.21, 0], [0.21, 0.035], [0.15, 0.045], [0.135, 0.1], [0.135, 0.17], [0.1, 0.19], [0.05, 0.195]], casing, 0, yC, SZ, null, 36); boltRing(g, 0, yC + 0.04, SZ, 0.185, 8, 'y', 0.012); boltRing(g, 0, yC + 0.19, SZ, 0.085, 4, 'y', 0.01);
    // 軸封沖洗管 (含旋風分離器) + 洩水管
    tube(g, [[0.36, NY + 0.1, SZ + 0.12], [0.36, yC + 0.12, SZ + 0.14], [0.12, yC + 0.12, SZ + 0.05]], 0.0075, cu, 0.04); drum(g, 0.02, 0.08, st, 0.36, yC - 0.02, SZ + 0.135, null, { s: 14, sh: false }); [[0.36, NY + 0.14], [0.36, yC + 0.05]].forEach(([x, y]) => drum(g, 0.013, 0.02, br, x, y, SZ + 0.13, null, { s: 6, sh: false }));
    tube(g, [[-0.14, yC + 0.06, SZ + 0.1], [-0.36, yC + 0.05, SZ + 0.3], [-0.38, 0.4, SZ + 0.42], [-0.38, 0.17, SZ + 0.56]], 0.009, cu, 0.06);

    // 馬達座 (開窗筒) + 間隔聯軸器 + 網狀護罩
    [yC + 0.02, yM - 0.02].forEach(y => lathe(g, [[mr - 0.05, -0.02], [mr + 0.05, -0.02], [mr + 0.05, 0.02], [mr - 0.05, 0.02], [mr - 0.05, -0.02]], casing, 0, y, SZ, null, 48));
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + Math.PI / 4, r = mr; rbox(g, 0.03, 0.42, 0.12, casing, Math.cos(a) * r, yC + 0.23, SZ + Math.sin(a) * r, 0.008).rotation.y = -a; rbox(g, 0.09, 0.42, 0.024, casing, Math.cos(a) * (r - 0.01), yC + 0.23, SZ + Math.sin(a) * (r - 0.01), 0.006, false).rotation.y = -a; }
    cyl(g, 0.034, 0.3, bt, 0, yC + 0.32, SZ, null, 20); [0.25, 0.37].forEach(y => { drum(g, 0.075, 0.035, st, 0, yC + y, SZ, null, { s: 28, sh: false }); boltRing(g, 0, yC + y + (y > 0.3 ? -0.022 : 0.022), SZ, 0.058, 6, 'y', 0.008); }); drum(g, 0.055, 0.09, st, 0, yC + 0.31, SZ, null, { s: 24, sh: false });
    const gr = m.yellow(), rg = 0.135; [0.2, 0.31, 0.42].forEach(y => torus(g, rg, 0.006, gr, 0, yC + y, SZ, 'y', 32)); for (let i = 0; i < 30; i++) { const a = i / 30 * TAU; box(g, 0.004, 0.22, 0.008, gr, Math.sin(a) * rg, yC + 0.31, SZ + Math.cos(a) * rg, false).rotation.y = a; }

    // 立式法蘭馬達 (TEFC, IM V1)：端蓋 + 散熱鰭片 + 風扇罩 + 防雨蓋
    lathe(g, [[mr + 0.05, 0], [mr + 0.055, 0.005], [mr + 0.055, 0.03], [mr + 0.012, 0.045], [mr + 0.012, 0.1], [mr - 0.012, 0.11]], motorM, 0, yM, SZ, null, 56); boltRing(g, 0, yM + 0.04, SZ, mr + 0.034, 8, 'y', 0.014); boltRing(g, 0, yM - 0.047, SZ, mr + 0.026, 8, 'y', 0.014, 0.5);
    cyl(g, mr - 0.01, ml - 0.1, motorM, 0, my + 0.02, SZ, null, 56, true);
    const nf = 44; for (let i = 0; i < nf; i++) { const a = i / nf * TAU; if (Math.abs(Math.cos(a)) > 0.93 && Math.sin(a) ** 2 < 0.14 && Math.cos(a) > 0) continue; box(g, 0.045, ml * 0.84, 0.007, motorM, Math.cos(a) * (mr + 0.008), my + 0.02, SZ + Math.sin(a) * (mr + 0.008), i % 4 === 0).rotation.y = -a; }
    lathe(g, [[mr - 0.01, -0.05], [mr + 0.012, -0.045], [mr + 0.012, 0]], motorM, 0, yF, SZ, null, 56); boltRing(g, 0, yF - 0.02, SZ, mr + 0.012, 4, 'y', 0.012);
    lathe(g, [[mr + 0.024, -0.03], [mr + 0.03, -0.02], [mr + 0.03, 0.12], [mr + 0.012, 0.165], [mr - 0.04, 0.18], [0, 0.182]], dark, 0, yF, SZ, null, 56);
    [0.45, 0.62, 0.79, 0.93].forEach(k => torus(g, (mr - 0.03) * k, 0.004, m.hole(), 0, yF + 0.183, SZ, 'y', 36)); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; cyl(g, 0.009, 0.06, dark, Math.cos(a) * (mr - 0.03), yF + 0.2, SZ + Math.sin(a) * (mr - 0.03), null, 8); }
    lathe(g, [[mr + 0.055, 0], [mr + 0.055, 0.008], [mr * 0.6, 0.02], [0, 0.024]], dark, 0, yF + 0.226, SZ, null, 48);
    PM.forEach(s => torus(g, 0.032, 0.011, st, s * (mr + 0.03) * 0.707, yF - 0.05, SZ - s * (mr + 0.03) * 0.707, 'z', 18).rotation.y = Math.PI / 4);
    // 接線盒 + 電纜接頭 + 金屬軟管 → 地面
    const tx = mr + 0.12, ty = my - 0.05; rbox(g, 0.1, 0.18, 0.18, motorM, mr + 0.03, ty, SZ, 0.008); rbox(g, 0.19, 0.3, 0.27, motorM, tx, ty, SZ, 0.014); rbox(g, 0.02, 0.31, 0.28, motorM, tx + 0.1, ty, SZ, 0.006); PM.forEach(a => PM.forEach(b => bolt(g, tx + 0.113, ty + a * 0.13, SZ + b * 0.115, 'x', 0.008))); label(g, '⚡ 3φ 480V', 0.12, 0.04, tx + 0.111, ty, SZ, { rotY: Math.PI / 2, bg: '#facc15' });
    drum(g, 0.034, 0.03, br, tx + 0.02, ty - 0.165, SZ + 0.05, null, { s: 6, sh: false }); hose(g, [[tx + 0.02, ty - 0.17, SZ + 0.05], [tx + 0.05, ty - 0.35, SZ + 0.12], [0.58, NY + 0.45, SZ + 0.36], [0.58, NY - 0.2, SZ + 0.42], [0.58, 0.15, SZ + 0.42]], 0.021, bk, 40); drum(g, 0.03, 0.03, br, 0.58, 0.16, SZ + 0.42, null, { s: 6, sh: false });
    // 接地線、軸承溫度/振動感測器
    hose(g, [[mr * 0.6, yM + 0.03, SZ + mr * 0.86], [0.3, yM - 0.3, SZ + 0.42], [0.42, 0.6, SZ + 0.46], [0.43, 0.215, SZ + 0.46]], 0.005, m.green(), 20); [[-0.7, yM + 0.075], [-0.7, yF - 0.1]].forEach(([a, y]) => { const x = Math.cos(a * Math.PI) * (mr + 0.03), z = SZ + Math.sin(-a * Math.PI) * (mr + 0.03); drum(g, 0.014, 0.05, st, x, y, z, null, { s: 12, sh: false }); });
  }
  function verticalSplitCasePump(kit, { id, pos, dnS, dnD, motorKW, color }) {
    const g = new THREE.Group(), { mr, my, yF } = pumpDim(motorKW);
    g.position.set(...pos);
    g.add(K.template(['pump', dnS, dnD, motorKW, color].join('_'), t => pumpBody(t, { dnS, dnD, motorKW, color })));
    // 銘牌 (馬達前後兩面，附底板)
    PM.forEach(s => { rbox(g, 0.31, 0.15, 0.012, m.alu(), 0, my + 0.1, SZ + s * (mr + 0.036), 0.003, false); label(g, `${id}\n${motorKW} kW · VFD`, 0.29, 0.13, 0, my + 0.1, SZ + s * (mr + 0.0425), { bg: '#0f172a', fg: '#ffffff', sub: '#93c5fd', rotY: s < 0 ? Math.PI : 0, px: 72 }); });

    const sL = 0.36, dL = 0.32;
    const nozzles = {
      Suction: { p: [-0.3 - sL, NY, 0], d: [-1, 0, 0], dn: dnS },
      Discharge: { p: [0.3 + dL, NY, 0], d: [1, 0, 0], dn: dnD },
    };
    const top = yF + 0.25;
    const res = finish(kit, g, nozzles, [1.4, top, 1.4], [0, top / 2, SZ], { type: 'Pump', id, name: `${id} 立式中開雙吸泵 (${motorKW} kW)` });
    const kb = worldBox(g, [-0.62, 0, SZ - 0.5], [0.62, top, SZ + 0.5]);
    kit.keepout(kb.min, kb.max, id);
    return res;
  }

  // ────────────────────────────────────────────────────────────────
  // V 型乾冷器：兩片傾斜盤管呈 V 型，頂部 2×6 風扇上吹
  // 局部：長軸 = x，配管端在 +x (上進下出)
  // ────────────────────────────────────────────────────────────────
  let _fin, _rotor;
  function finMat() {
    if (_fin) return _fin;
    const t = K.canvasTex(256, 128, g => {
      g.fillStyle = '#8f9ba8'; g.fillRect(0, 0, 256, 128);
      for (let x = 0; x < 256; x += 4) { g.fillStyle = '#5f6b78'; g.fillRect(x, 0, 2, 128); g.fillStyle = '#c3ccd6'; g.fillRect(x + 2, 0, 1, 128); }
      for (let y = 4; y < 128; y += 16) { g.fillStyle = 'rgba(30,38,48,0.35)'; g.fillRect(0, y, 256, 3); }
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(16, 3);
    return (_fin = new THREE.MeshStandardMaterial({ map: t, metalness: 0.55, roughness: 0.45 }));
  }
  // 風扇轉子：7 片後掠扭轉翼 + EC 外轉子馬達殼 (上吹，繞 +y 正轉)
  function rotorGeo(R) {
    if (_rotor) return _rotor;
    const g = new THREE.Group(), blade = std('dcBlade', 0x2a323d, 0.15, 0.45, {}), pos = [], nor = [], uv = [], idx = [], NR = 7, NC = 5, n = 7;
    for (let b = 0; b < n; b++) [1, -1].forEach(side => {
      const o = pos.length / 3, P = [];
      for (let i = 0; i <= NR; i++) { const t = i / NR, r = 0.12 + (R * 0.965 - 0.12) * t, ch = 0.2 + 0.09 * Math.sin(t * Math.PI * 0.8), pit = 0.75 - 0.4 * t, sw = -0.3 * t * t; for (let j = 0; j <= NC; j++) { const c = (j / NC - 0.5) * ch, cam = 0.02 * (1 - (2 * j / NC - 1) ** 2), a = b / n * TAU + sw + c * Math.cos(pit) / r; P.push(V3(r * Math.cos(a), c * Math.sin(pit) + cam + side * 0.002, r * Math.sin(a))); uv.push(t, j / NC); } }
      const N = P.map(() => V3(0, 0, 0)), W = NC + 1, tri = (a, c, d) => { const q = P[c].clone().sub(P[a]).cross(P[d].clone().sub(P[a])); if (q.y * side < 0) { [c, d] = [d, c]; q.negate(); } [a, c, d].forEach(k => N[k].add(q)); idx.push(o + a, o + c, o + d); };
      for (let i = 0; i < NR; i++) for (let j = 0; j < NC; j++) { const a = i * W + j; tri(a, a + 1, a + W); tri(a + 1, a + W + 1, a + W); }
      P.forEach((p, k) => { pos.push(p.x, p.y, p.z); const q = N[k].normalize(); nor.push(q.x, q.y, q.z); });
    });
    add(g, K.geom(pos, nor, uv, idx), blade, 0, 0, 0, false);
    lathe(g, [[0.1, -0.07], [0.125, -0.06], [0.125, 0.05], [0.115, 0.062], [0.05, 0.068], [0, 0.068]], m.black(), 0, 0, 0, null, 28, false); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; box(g, 0.05, 0.006, 0.005, m.dark(), Math.cos(a) * 0.08, 0.068, Math.sin(a) * 0.08, false).rotation.y = -a; }
    K.bake(g); return (_rotor = g.children[0]);
  }

  const DC = { L: 12.6, W: 2.3, YB: 0.9, YT: 2.5, ZB: 0.32, fanR: 0.5 };
  function dryCoolerBody(g, fans) {
    const { L, W, YB, YT, ZB, fanR } = DC, zt = W / 2, nSec = fans / 2, ls = L / nSec;
    const frame = std('dcFrame', 0xcfd5db, 0.35, 0.45), galv = m.zinc(), dark = m.dark(), cu = m.copper(), st = m.steel(), bk = m.black();
    // V 型盤管：每節一片，含上下不鏽鋼框與端板
    const slant = Math.hypot(zt - ZB, YT - YB), ang = Math.atan2(zt - ZB, YT - YB), zAt = y => (y - YB) / (YT - YB) * (zt - ZB) + ZB;
    PM.forEach(s => {
      const c = new THREE.Group(); c.position.set(0, (YB + YT) / 2, s * (zt + ZB) / 2); c.rotation.x = s * ang; g.add(c);
      for (let i = 0; i < nSec; i++) add(c, K.G('finbox', () => new THREE.BoxGeometry(ls - 0.07, slant - 0.12, 0.13)), finMat(), -L / 2 + (i + 0.5) * ls, 0, 0);
      PM.forEach(t => rbox(c, L - 0.04, 0.06, 0.15, galv, 0, t * (slant / 2 - 0.03), 0, 0.006));
      for (let i = 0; i <= nSec; i++) { const x = -L / 2 + i * ls + (i ? i === nSec ? -0.03 : 0 : 0.03); rbox(c, 0.05, slant, 0.155, galv, x, 0, 0, 0.005); for (let k = 0; k < 6; k++) bolt(c, x, (k / 5 - 0.5) * slant * 0.9, s * 0.081, 'z', 0.009); }
      // 遠端 (-x) 回彎頭：4 排 × 多列銅管 U 彎
      for (let r = 0; r < 20; r++) [-0.033, 0.033].forEach((z, q) => { const o = torus(c, 0.022, 0.0075, cu, -L / 2 - 0.004, (r - 9.5) * (slant - 0.16) / 20 + (q ? 0.02 : 0), z, 'z', 8, Math.PI); o.rotation.z = Math.PI / 2; });
      // 配管端 (+x)：集管 → 各迴路銅管
      [[-0.045, 0.0], [0.045, 0.02]].forEach(([z, dy]) => { for (let r = 0; r < 16; r++) { const y = (r - 7.5) * (slant - 0.2) / 16 + dy; cyl(c, 0.0085, 0.17, cu, L / 2 + 0.06, y, z, 'x', 8); } });
    });
    // V 形端板 / 隔板
    for (let i = 0; i <= nSec; i++) { const end = i === 0 || i === nSec; if (i === nSec) continue; K.slab(g, [[-ZB + 0.08, YB], [ZB - 0.08, YB], [zt - 0.13, YT], [-zt + 0.13, YT]], end ? 0.02 : 0.012, end ? frame : galv, -L / 2 + i * ls + (end ? 0.02 : 0), 0, 0).rotation.y = Math.PI / 2; }
    K.slab(g, [[-ZB + 0.08, YB], [ZB - 0.08, YB], [zt - 0.13, YT], [-zt + 0.13, YT]], 0.02, frame, L / 2 - 0.02, 0, 0).rotation.y = Math.PI / 2;
    // 風扇甲板：每節兩片折邊板 + 底部集水盤
    for (let i = 0; i < nSec; i++) PM.forEach(s => rbox(g, ls - 0.006, 0.06, zt + 0.014, frame, -L / 2 + (i + 0.5) * ls, YT + 0.03, s * (zt + 0.02) / 2, 0.008));
    PM.forEach(s => { rbox(g, L + 0.05, 0.1, 0.03, frame, 0, YT - 0.02, s * (zt + 0.015), 0.006); for (let i = 0; i < nSec * 3; i++) bolt(g, -L / 2 + (i + 0.5) * ls / 3, YT - 0.02, s * (zt + 0.033), 'z', 0.009); });
    rbox(g, L, 0.03, ZB * 2 + 0.1, galv, 0, YB - 0.055, 0, 0.006); PM.forEach(s => rbox(g, L, 0.07, 0.012, galv, 0, YB - 0.03, s * (ZB + 0.05), 0.003, false));
    // 立柱 (折彎 C 型鋼) + 縱樑 + 斜撐 + 腳座
    for (let i = 0; i <= nSec; i++) {
      const x = -L / 2 + i * ls;
      PM.forEach(s => {
        const z = s * (zt - 0.06); rbox(g, 0.1, YT - 0.05, 0.012, frame, x, YT / 2, z + s * 0.044, 0.003); PM.forEach(a => rbox(g, 0.012, YT - 0.05, 0.09, frame, x + a * 0.045, YT / 2, z, 0.003));
        rbox(g, 0.2, 0.014, 0.2, st, x, 0.024, z, 0.003); rbox(g, 0.18, 0.018, 0.18, m.rubber(), x, 0.009, z, 0.003, false); PM.forEach(a => { cyl(g, 0.009, 0.05, m.bolt(), x + a * 0.075, 0.05, z, null, 8); bolt(g, x + a * 0.075, 0.04, z, null, 0.016); });
        const a = V3(x, 0.36, z - s * 0.02), b = V3(x, YB - 0.12, s * (ZB + 0.02)), d = b.clone().sub(a), o = rbox(g, 0.045, d.length(), 0.045, frame, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, 0.005); o.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize());
        K.slab(g, [[-0.09, -0.07], [0.09, -0.07], [0.09, 0.07], [-0.09, 0.07]], 0.01, galv, x, 0.33, z + s * 0.053, false); PM.forEach(q => bolt(g, x + q * 0.06, 0.33, z + s * 0.06, 'z', 0.011));
      });
      rbox(g, 0.07, 0.07, W - 0.14, frame, x, 0.3, 0, 0.006); rbox(g, 0.06, 0.05, W - 0.14, frame, x, YB - 0.095, 0, 0.006);
    }
    PM.forEach(s => { const z = s * (zt - 0.06); rbox(g, L, 0.08, 0.05, frame, 0, YB - 0.1, z, 0.006); rbox(g, L, 0.08, 0.05, frame, 0, 0.3, z, 0.006); });
    // 風扇：導流喇叭口 + 防護網 + 馬達支臂
    const fanY = YT + 0.06, xs = [];
    for (let i = 0; i < nSec; i++) {
      const x = -L / 2 + (i + 0.5) * ls;
      [-0.57, 0.57].forEach(z => {
        xs.push([x, z]); const sh = std('dcShroud', 0x3b4553, 0.25, 0.5);
        lathe(g, [[fanR + 0.055, 0], [fanR + 0.055, 0.02], [fanR + 0.03, 0.035], [fanR + 0.022, 0.23], [fanR + 0.05, 0.3], [fanR + 0.05, 0.315], [fanR + 0.03, 0.315], [fanR + 0.006, 0.23], [fanR + 0.006, 0.0]], sh, x, fanY, z, null, 48);
        add(g, K.G('fanhole', () => new THREE.CircleGeometry(fanR + 0.01, 40).rotateX(-Math.PI / 2)), m.hole(), x, fanY + 0.004, z, false); boltRing(g, x, fanY + 0.026, z, fanR + 0.044, 8, 'y', 0.008);
        for (let k = 1; k <= 7; k++) torus(g, 0.1 + (fanR - 0.07) * k / 7, 0.0035, galv, x, fanY + 0.318 + 0.02 * (1 - (k / 7) ** 2), z, 'y', 40); for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI, o = cyl(g, 0.004, fanR * 2 + 0.07, galv, x, fanY + 0.322, z, 'x', 5); o.rotation.set(0, a, Math.PI / 2, 'YXZ'); }
        drum(g, 0.1, 0.01, galv, x, fanY + 0.338, z, null, { s: 24, sh: false }); [0, 1, 2, 3].forEach(k => { const a = k * Math.PI / 2 + Math.PI / 4; rbox(g, fanR, 0.018, 0.03, st, x + Math.cos(a) * fanR / 2, fanY + 0.03, z + Math.sin(a) * fanR / 2, 0.003, false).rotation.y = -a; });
      });
    }
    // 風扇電纜線槽 (甲板中線) + 分支
    rbox(g, L - 0.4, 0.05, 0.06, galv, 0, YT + 0.085, 0, 0.004, false); xs.forEach(([x, z]) => hose(g, [[x, YT + 0.1, Math.sign(z) * 0.0], [x + 0.03, YT + 0.085, Math.sign(z) * 0.02], [x + 0.03, YT + 0.075, Math.sign(z) * 0.03]], 0.008, bk, 4));
    [-L / 2 + 0.1, L / 2 - 0.1].forEach(x => PM.forEach(s => { rbox(g, 0.09, 0.1, 0.014, st, x, YT + 0.09, s * (zt - 0.02), 0.004, false); torus(g, 0.022, 0.007, st, x, YT + 0.12, s * (zt - 0.02), 'z', 14); }));
    // 盤管集管 (配管端 +x)：上=進水、下=出水
    const hx = L / 2 + 0.16;
    PM.forEach(s => {
      const c = new THREE.Group(); c.position.set(hx, (YB + YT) / 2, s * (zt + ZB) / 2); c.rotation.x = s * ang; g.add(c);
      drum(c, 0.056, slant - 0.1, cu, 0, 0, -0.045 * s, null, { b: 0.02, s: 24 }); drum(c, 0.056, slant - 0.1, cu, 0, 0, 0.075 * s, null, { b: 0.02, s: 24 }); PM.forEach(t => { cyl(c, 0.008, 0.05, m.brass(), 0.05, t * (slant / 2 - 0.13), 0.075 * s, 'x', 8); drum(c, 0.014, 0.025, m.brass(), 0.085, t * (slant / 2 - 0.13), 0.075 * s, 'x', { s: 6, sh: false }); });
      [-0.3, 0.3].forEach(t => rbox(c, 0.16, 0.03, 0.2, galv, -0.09, t * slant, 0, 0.004, false));
    });
    const YI = 2.25, YO = 1.05;
    [[YI, 0.022], [YO, -0.022]].forEach(([y]) => { const w = zAt(y); cyl(g, 0.08, w * 2, cu, hx, y, 0, 'z', 28, true); PM.forEach(s => lathe(g, [[0.08, 0], [0.078, 0.02], [0.05, 0.045], [0, 0.055]], cu, hx, y, s * w, 'z', 28, false).rotation.x = s * Math.PI / 2); stub(g, 0.084, 0.3, cu, hx, y, 0, 'x', 1); });
    // 排氣/排水閥
    cyl(g, 0.012, 0.09, m.brass(), hx, YI + 0.12, 0.25, null, 10); drum(g, 0.03, 0.06, m.brass(), hx, YI + 0.19, 0.25, null, { s: 18, sh: false }); cyl(g, 0.012, 0.08, m.brass(), hx, YO - 0.11, 0.25, null, 10); drum(g, 0.02, 0.04, m.brass(), hx, YO - 0.165, 0.25, null, { s: 6, sh: false }); box(g, 0.012, 0.012, 0.07, m.red(), hx + 0.02, YO - 0.165, 0.28, false);
    // EC 控制箱 (隔離開關 + 通風百葉 + 電纜接頭)
    const cg = new THREE.Group(); cg.position.set(L / 2 + 0.02, 0.72, -0.82); cg.rotation.y = Math.PI / 2; g.add(cg);
    rbox(cg, 0.46, 0.66, 0.18, m.cab(), 0, 0, 0.09, 0.01); rbox(cg, 0.48, 0.02, 0.21, m.cab(), 0, 0.34, 0.1, 0.005, false); rbox(cg, 0.43, 0.62, 0.012, m.cab(), 0, 0, 0.184, 0.005, false); K.louver(cg, 0.26, 0.1, 0, -0.22, 0.19, m.cab(), 4); rbox(cg, 0.09, 0.09, 0.01, m.yellow(), 0.1, 0.1, 0.194, 0.004, false); rbox(cg, 0.022, 0.075, 0.03, m.red(), 0.1, 0.1, 0.21, 0.005, false);
    [m.green(), m.red()].forEach((c, i) => drum(cg, 0.013, 0.016, c, -0.13 + i * 0.06, 0.1, 0.196, 'z', { s: 14, sh: false })); label(cg, 'EC FAN CONTROL', 0.26, 0.045, -0.03, 0.22, 0.1912, { bg: '#10233f', fg: '#ffffff' }); label(cg, '⚡ 高壓危險', 0.13, 0.04, -0.11, -0.04, 0.1912, { bg: '#facc15' }); PM.forEach(s => K.hinge(cg, -0.225, s * 0.22, 0.188));
    [-0.12, -0.04, 0.04].forEach(x => { drum(cg, 0.018, 0.024, m.brass(), x, -0.342, 0.09, null, { s: 6, sh: false }); hose(cg, [[x, -0.35, 0.09], [x, -0.46, 0.09], [x - 0.02, -0.6, 0.02], [x - 0.02, -0.7, -0.02]], 0.011, bk, 12); });
    rbox(g, 0.04, 1.42, 0.06, galv, L / 2 + 0.03, 1.79, -1.08, 0.004, false);
  }
  function dryCooler(kit, { id, pos, rotY, fans }) {
    const g = new THREE.Group(), { L, W, YT, fanR } = DC, zt = W / 2;
    g.position.set(...pos); g.rotation.y = rotY || 0;
    g.add(K.template('dc' + fans, t => dryCoolerBody(t, fans)));
    const rotors = [], src = rotorGeo(fanR);
    for (let i = 0; i < fans / 2; i++) [-0.57, 0.57].forEach(z => {
      const r = new THREE.Mesh(src.geometry, src.material); r.position.set(-L / 2 + (i + 0.5) * L / (fans / 2), YT + 0.06 + 0.17, z); r.rotation.y = (i * 1.7 + z) * 2; r.receiveShadow = true; r.userData.dyn = true; g.add(r); rotors.push(r);
    });
    // 銘牌 (配管端外側柱面 + 兩側長面)
    const txt = `${id}  V-TYPE DRY COOLER\n${PLANT_SPEC.D.dcUnitKW} kW · ${fans}×Ø910 EC FAN`, o = { bg: '#0f172a', fg: '#e2e8f0', sub: '#94a3b8', px: 72 };
    PM.forEach(s => { rbox(g, 1.24, 0.27, 0.012, m.alu(), L / 2 - 1.4, 0.62, s * (zt - 0.02), 0.003, false); label(g, txt, 1.2, 0.23, L / 2 - 1.4, 0.62, s * (zt - 0.0135), { ...o, rotY: s < 0 ? Math.PI : 0 }); });
    PM.forEach(s => [-1, 1].forEach(a => rbox(g, 0.03, 0.4, 0.012, m.zinc(), L / 2 - 1.4 + a * 0.45, 0.62, s * (zt - 0.03), 0.003, false)));

    const YI = 2.25, YO = 1.05, hx = L / 2 + 0.16, st = 0.3;
    const nozzles = {
      In: { p: [hx + st, YI, 0], d: [1, 0, 0], dn: 150 },
      Out: { p: [hx + st, YO, 0], d: [1, 0, 0], dn: 150 },
    };
    const res = finish(kit, g, nozzles, [L + 0.6, 2.9, W + 0.1], [0.2, 1.45, 0], { type: 'DryCooler', id, name: `${id} V 型乾冷器 (${PLANT_SPEC.D.dcUnitKW} kW)` });
    Object.values(res.nozzles).forEach(n => kit.flange(n.p.clone().addScaledVector(n.d, -0.015), n.d, 150));
    res.rotors = rotors;
    const kb = worldBox(g, [-L / 2 - 0.05, 0, -zt - 0.02], [hx + 0.1, YT + 0.4, zt + 0.02]);
    kit.keepout(kb.min, kb.max, id);
    return res;
  }

  return { chiller, verticalSplitCasePump, dryCooler, finish, worldBox, stub };
})();
