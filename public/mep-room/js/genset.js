// ═══════════════════════════════════════════════════════════════════
// 柴油發電機組：V16 引擎、散熱水箱、發電機、隔音罩、日用油箱
// 局部 −x 為散熱水箱端、+x 為發電機端；APP.textures.generatorScreen 由 app.js 提供
// 對外介面：canopyAssembly (掀罩)、engineGroup (震動)、fanGroup / altFanGroup (繞 x 轉)、smokeGroup
// ═══════════════════════════════════════════════════════════════════
function createDetailedGenerator() {
  const { M, std, led, box, rbox, cyl, add } = MepKit, K = MepParts, m = K.m;
  const Y = std('catY', 0xeab308, 0.25, 0.45), blk = std('gBlk', 0x23272e, 0.5, 0.5), iron = std('gIron', 0x4a525c, 0.55, 0.5), eng = std('gEng', 0xd9a514, 0.25, 0.45), hot = std('gHot', 0x7a6a5c, 0.7, 0.55), pipe = std('gPipe', 0x9aa1a9, 0.85, 0.35), foam = std('foam', 0x2a2e35, 0, 1);
  const genset = new THREE.Group(), grp = (parent, live) => { const g = new THREE.Group(); if (live) g.userData.live = true; parent.add(g); return g; };
  const flange = (p, r, x, y, z, axis) => { cyl(p, r * 1.45, 0.022, m.steel(), x, y, z, axis, 20); K.boltRing(p, x, y, z, r * 1.25, 8, axis || 'y', 0.011); };

  // ── 底座：雙縱樑 + 橫樑 + 堆高機孔 + 避震器 ──────────────────────
  [-1, 1].forEach(s => { rbox(genset, 5.4, 0.05, 0.24, blk, 0, 0.375, s * 0.98, 0.006); rbox(genset, 5.4, 0.05, 0.24, blk, 0, 0.025, s * 0.98, 0.006); rbox(genset, 5.4, 0.32, 0.03, blk, 0, 0.2, s * 0.98, 0.004); for (let i = 0; i < 10; i++) rbox(genset, 0.02, 0.3, 0.2, blk, -2.5 + i * 0.555, 0.2, s * 0.98, 0.003); [-1, 1].forEach(a => { rbox(genset, 0.72, 0.17, 0.05, Y, a, 0.2, s * 1.08, 0.006); box(genset, 0.62, 0.11, 0.004, m.hole(), a, 0.2, s * 1.107, false); }); [-2.55, 2.55].forEach(x => { K.torus(genset, 0.05, 0.016, Y, x, 0.3, s * 1.115, 'z', 16); }); });
  [-2.66, -1.7, -0.6, 0.5, 1.6, 2.66].forEach(x => rbox(genset, 0.1, 0.24, 1.9, blk, x, 0.22, 0, 0.006)); box(genset, 5.3, 0.012, 1.9, iron, 0, 0.402, 0);
  // 底座油盆邊、接地端子
  K.busbar(genset, 0.24, 0.04, 0.008, 2.3, 0.2, 1.1); K.label(genset, '接地', 0.08, 0.035, 2.3, 0.27, 1.1, '#22c55e', '#facc15');

  // ── 引擎 (V16) ───────────────────────────────────────────────
  const E = grp(genset, true), xe = -0.42, L = 2.0, a30 = Math.PI / 6;
  rbox(E, L * 0.94, 0.2, 0.52, blk, xe, 0.58, 0, 0.03); for (let i = 0; i < 12; i++) [-1, 1].forEach(s => K.bolt(E, xe - 0.88 + i * 0.16, 0.69, s * 0.275, null, 0.011));       // 油底殼
  rbox(E, L, 0.36, 0.7, eng, xe, 0.87, 0, 0.03); rbox(E, L, 0.18, 0.5, eng, xe, 1.1, 0, 0.03); for (let i = 0; i < 8; i++) [-1, 1].forEach(s => { rbox(E, 0.17, 0.2, 0.014, eng, xe - 0.86 + i * 0.245, 0.88, s * 0.354, 0.006); K.corners(E, 0.13, 0.16, xe - 0.86 + i * 0.245, 0.88, s * 0.362, 0.008); });      // 曲軸箱檢修蓋
  [-1, 1].forEach(s => {
    const bank = new THREE.Group(); bank.position.set(xe, 1.0, s * 0.12); bank.rotation.x = s * a30; E.add(bank);
    rbox(bank, L, 0.36, 0.3, eng, 0, 0.18, 0, 0.02);
    for (let i = 0; i < 8; i++) {
      const x = -0.86 + i * 0.245; rbox(bank, 0.22, 0.1, 0.3, iron, x, 0.41, 0, 0.012); rbox(bank, 0.205, 0.1, 0.25, eng, x, 0.51, 0, 0.03); [-1, 1].forEach(p => [-1, 1].forEach(q => K.bolt(bank, x + p * 0.075, 0.565, q * 0.09, null, 0.01)));
      K.tube(bank, [[x, 0.4, -s * 0.15], [x, 0.44, -s * 0.21], [x + 0.02, 0.38, -s * 0.25]], 0.036, hot, 8, 10); cyl(bank, 0.009, 0.24, m.tin(), x + 0.06, 0.38, s * 0.165, null, 8); K.tube(bank, [[x - 0.05, 0.46, s * 0.15], [x - 0.05, 0.42, s * 0.19], [x - 0.05, 0.27, s * 0.185]], 0.006, m.tin(), 8, 6);       // 排氣短管、挺桿管、噴油管
    }
    cyl(bank, 0.018, L * 0.96, m.tin(), 0, 0.26, s * 0.185, 'x', 10); K.duct(bank, L * 0.9, 0.04, 0, 0.1, s > 0 ? 0.15 : -0.195);                               // 高壓共軌、線束槽
  });
  // V 谷：進氣歧管 / 中冷器；排氣總管包覆隔熱
  rbox(E, 1.5, 0.15, 0.26, m.alu(), xe - 0.1, 1.62, 0, 0.03); for (let i = 0; i < 12; i++) rbox(E, 0.02, 0.165, 0.275, iron, xe - 0.78 + i * 0.124, 1.62, 0, 0.004); [-1, 1].forEach(s => { cyl(E, 0.06, L * 0.95, hot, xe + 0.05, 1.4, s * 0.075, 'x', 16); for (let i = 0; i < 7; i++) K.torus(E, 0.062, 0.006, iron, xe - 0.75 + i * 0.26, 1.4, s * 0.075, 'x', 16); });
  // 雙渦輪增壓器：渦殼 + 壓氣機殼 + 空氣濾清器
  [-1, 1].forEach(s => {
    const x = 0.62, y = 1.62, z = s * 0.27; K.torus(E, 0.1, 0.055, hot, x + 0.1, y, z, 'x', 22); cyl(E, 0.1, 0.12, hot, x + 0.1, y, z, 'x', 20); cyl(E, 0.055, 0.14, iron, x, y, z, 'x', 16); K.torus(E, 0.095, 0.045, m.alu(), x - 0.1, y, z, 'x', 22); cyl(E, 0.09, 0.1, m.alu(), x - 0.1, y, z, 'x', 20); K.boltRing(E, x - 0.02, y, z, 0.085, 8, 'x', 0.007);
    K.tube(E, [[x - 0.12, y + 0.08, z * 0.9], [x - 0.24, y + 0.13, z * 0.6], [x - 0.36, y + 0.03, z * 0.25]], 0.045, m.alu(), 12, 12); K.tube(E, [[x + 0.14, y, z], [0.8, y + 0.06, z * 0.8], [0.8, y + 0.24, z * 0.35], [0.8, 2.12, 0]], 0.06, hot, 14, 14);
    K.tube(E, [[x - 0.15, y, z], [x - 0.26, y + 0.02, s * 0.42], [x - 0.3, y + 0.12, s * 0.56]], 0.06, M.rubber(), 12, 12); cyl(E, 0.13, 0.42, m.black(), x - 0.5, y + 0.14, s * 0.62, 'x', 26); for (let i = 0; i < 9; i++) K.torus(E, 0.131, 0.006, blk, x - 0.68 + i * 0.045, y + 0.14, s * 0.62, 'x', 26); cyl(E, 0.137, 0.025, pipe, x - 0.285, y + 0.14, s * 0.62, 'x', 26); K.label(E, 'AIR', 0.12, 0.06, x - 0.5, y + 0.14, s * 0.76, '#dc2626', '#fff', s > 0 ? 0 : Math.PI);
    // 引擎腳座 + 避震墊
    [-0.8, 0.8].forEach(dx => { rbox(E, 0.2, 0.2, 0.16, iron, xe + dx, 0.62, s * 0.38, 0.015); cyl(genset, 0.07, 0.08, M.rubber(), xe + dx, 0.46, s * 0.4, null, 18); rbox(genset, 0.22, 0.02, 0.2, m.steel(), xe + dx, 0.51, s * 0.4, 0.004); K.bolt(genset, xe + dx, 0.53, s * 0.4, null, 0.018); });
  });
  // 機油 / 燃油濾清器排、機油冷卻器、儀表板、油尺 (維修側 +z)
  [-1.12, -0.97, -0.82].forEach(x => { cyl(E, 0.058, 0.23, m.cream(), x, 0.74, 0.46, null, 20); cyl(E, 0.062, 0.03, blk, x, 0.87, 0.46, null, 20); K.label(E, 'OIL', 0.06, 0.035, x, 0.74, 0.5185, '#facc15', '#111'); }); rbox(E, 0.5, 0.06, 0.13, iron, -0.97, 0.91, 0.44, 0.01);
  [-0.58, -0.45].forEach(x => { cyl(E, 0.048, 0.2, m.blue(), x, 0.76, 0.45, null, 18); cyl(E, 0.052, 0.03, blk, x, 0.875, 0.45, null, 18); cyl(E, 0.03, 0.05, M.glass(), x, 0.64, 0.45, null, 14); }); rbox(E, 0.3, 0.05, 0.12, iron, -0.515, 0.905, 0.43, 0.01);
  cyl(E, 0.075, 0.62, iron, 0.08, 0.66, 0.44, 'x', 20); [-0.24, 0.4].forEach(x => flange(E, 0.055, x, 0.66, 0.44, 'x')); rbox(E, 0.4, 0.17, 0.03, blk, 0.12, 0.97, 0.39, 0.006); [0, 1, 2].forEach(i => K.gauge(E, 0.045, 0 + i * 0.12, 0.97, 0.405)); K.tube(E, [[-0.27, 0.62, 0.36], [-0.27, 0.85, 0.43], [-0.27, 1.02, 0.44]], 0.007, m.tin(), 8, 6); K.torus(E, 0.022, 0.006, Y, -0.27, 1.04, 0.44, 'x', 14);
  // 對側 (−z)：ECU、啟動馬達、充電發電機、線束
  rbox(E, 0.34, 0.24, 0.07, m.alu(), -0.2, 0.9, -0.41, 0.01); for (let i = 0; i < 9; i++) box(E, 0.01, 0.2, 0.02, m.alu(), -0.34 + i * 0.035, 0.9, -0.45, false); K.label(E, 'ECM', 0.1, 0.04, -0.2, 1.05, -0.37, '#f8fafc', '#0f172a', Math.PI); K.tube(E, [[-0.36, 0.84, -0.42], [-0.6, 0.76, -0.46], [-1.0, 0.78, -0.43], [-1.3, 0.95, -0.4]], 0.016, M.rubber()); [[0.35, 0.72], [0.35, 0.9]].forEach(([x, y]) => { cyl(E, 0.06, 0.3, blk, x, y, -0.43, 'x', 18); cyl(E, 0.03, 0.2, iron, x, y + 0.075, -0.45, 'x', 14); });
  // 飛輪殼、前端齒輪室、減震器、皮帶
  cyl(E, 0.44, 0.16, iron, 0.66, 0.95, 0, 'x', 36); K.boltRing(E, 0.745, 0.95, 0, 0.41, 20, 'x', 0.013); rbox(E, 0.09, 0.66, 0.66, eng, -1.46, 0.96, 0, 0.03); cyl(E, 0.17, 0.09, blk, -1.55, 0.8, 0, 'x', 28); cyl(E, 0.1, 0.08, iron, -1.55, 1.18, 0, 'x', 24); [-0.02, 0.02].forEach(o => [-1, 1].forEach(s => K.tube(E, [[-1.55 + o, 0.8, s * 0.172], [-1.55 + o, 1.0, s * 0.137], [-1.55 + o, 1.18, s * 0.102]], 0.008, M.rubber(), 4, 6)));
  // ── 發電機 (交流) ───────────────────────────────────────────
  const xa = 1.42; cyl(E, 0.47, 0.98, blk, xa, 0.95, 0, 'x', 40); for (let i = 0; i < 26; i++) { const t = i / 26 * Math.PI * 2; const r = rbox(E, 0.9, 0.012, 0.035, blk, xa, 0.95 + Math.sin(t) * 0.482, Math.cos(t) * 0.482, 0.003, false); r.rotation.x = -t + Math.PI / 2; } [0.94, 1.9].forEach(x => { cyl(E, 0.5, 0.04, iron, x, 0.95, 0, 'x', 40); K.boltRing(E, x + (x > 1 ? 0.024 : -0.024), 0.95, 0, 0.475, 16, 'x', 0.012); });
  const win = add(E, new THREE.TorusGeometry(0.34, 0.075, 12, 36), M.copper(), 1.94, 0.95, 0); win.rotation.y = Math.PI / 2; for (let i = 0; i < 24; i++) { const t = i / 24 * Math.PI * 2, b = rbox(E, 0.17, 0.03, 0.016, m.epoxy(), 1.94, 0.95 + Math.sin(t) * 0.34, Math.cos(t) * 0.34, 0.003, false); b.rotation.x = -t; }
  const cage = [0.2, 0.32, 0.44]; cage.forEach(r => K.torus(E, r, 0.006, pipe, 2.05, 0.95, 0, 'x', 32)); for (let i = 0; i < 6; i++) { const b = box(E, 0.006, 0.9, 0.012, pipe, 2.05, 0.95, 0, false); b.rotation.x = i * Math.PI / 6; } cyl(E, 0.07, 0.2, iron, 2.0, 0.95, 0, 'x', 20); [-1, 1].forEach(s => rbox(E, 0.7, 0.1, 0.18, blk, xa, 0.46, s * 0.33, 0.01));
  // 接線箱、出線銅排與電纜、AVR
  rbox(E, 0.74, 0.42, 0.74, blk, xa, 1.62, 0, 0.012); rbox(E, 0.68, 0.36, 0.012, iron, xa, 1.62, 0.374, 0.004); K.corners(E, 0.62, 0.3, xa, 1.62, 0.382, 0.01); K.warn(E, 0.2, xa, 1.66, 0.383, '⚠ 480 V'); K.perf(E, 0.5, 0.12, xa, 1.49, 0.3815); [-0.24, -0.08, 0.08, 0.24].forEach((z, i) => { cyl(E, 0.05, 0.05, m.tin(), 1.8, 1.56, z, 'x', 14); cyl(E, 0.04, 0.05, m.black(), 1.84, 1.56, z, 'x', 14); K.tube(E, [[1.76, 1.56, z], [1.9, 1.55, z], [2.06, 1.42, z * 1.5], [2.18, 0.95, z * 2.2], [2.2, 0.41, z * 2.2]], 0.03, i < 3 ? m.ph(i) : m.black(), 16, 10); });
  const af = grp(genset, true); af.position.set(1.99, 0.95, 0); cyl(af, 0.12, 0.04, m.alu(), 0, 0, 0, 'x', 20); for (let i = 0; i < 12; i++) { const b = new THREE.Group(); b.rotation.x = i / 12 * Math.PI * 2; af.add(b); rbox(b, 0.05, 0.14, 0.012, m.alu(), 0, 0.18, 0, 0.003, false).rotation.y = 0.3; }

  // ── 散熱水箱 + 風扇罩 + 冷卻水管 ─────────────────────────────
  rbox(genset, 0.2, 1.3, 1.5, blk, -2.1, 1.16, 0, 0.01); rbox(genset, 0.26, 0.14, 1.54, blk, -2.1, 1.88, 0, 0.02); rbox(genset, 0.26, 0.14, 1.54, blk, -2.1, 0.5, 0, 0.02); for (let i = 0; i < 44; i++) box(genset, 0.21, 1.2, 0.006, m.alu(), -2.1, 1.18, -0.7 + i * 0.0325, false); cyl(genset, 0.05, 0.05, m.tin(), -2.1, 1.97, 0.3, null, 18);
  const sh = add(genset, new THREE.CylinderGeometry(0.6, 0.74, 0.26, 36, 1, true), std('shroud', 0x20262e, 0.4, 0.5, { side: THREE.DoubleSide }), -1.86, 1.12, 0); sh.rotation.z = -Math.PI / 2; [0.25, 0.4, 0.54].forEach(r => K.torus(genset, r, 0.006, pipe, -1.7, 1.12, 0, 'x', 32));
  const fg = grp(genset, true); fg.position.set(-1.79, 1.12, 0); cyl(fg, 0.12, 0.1, iron, 0, 0, 0, 'x', 24); K.boltRing(fg, 0.055, 0, 0, 0.085, 6, 'x', 0.01); for (let i = 0; i < 8; i++) { const b = new THREE.Group(); b.rotation.x = i / 8 * Math.PI * 2; fg.add(b); rbox(b, 0.014, 0.46, 0.19, Y, 0, 0.33, 0, 0.005).rotation.y = 0.5; }
  [[1.24, 1.86, 0.24], [0.62, 0.52, -0.42]].forEach(([y0, y1, z]) => { K.tube(genset, [[-1.44, y0, z], [-1.56, y0 + (y1 - y0) * 0.12, z * 1.2], [-1.72, y0 + (y1 - y0) * 0.6, z * 1.6], [-1.86, y1, z * 1.75], [-2.02, y1, z * 1.75]], 0.05, M.rubber(), 16, 14); cyl(genset, 0.056, 0.022, m.tin(), -1.95, y1, z * 1.75, 'x', 18); });

  // ── 啟動電瓶組 (−z 側) ──────────────────────────────────────
  [0.95, 1.3].forEach((x, i) => { rbox(genset, 0.3, 0.22, 0.2, m.black(), x, 0.53, -0.72, 0.01); rbox(genset, 0.31, 0.03, 0.21, m.duct(), x, 0.645, -0.72, 0.005); [-0.1, 0.1].forEach((d, k) => { cyl(genset, 0.016, 0.03, m.tin(), x + d, 0.67, -0.72, null, 12); rbox(genset, 0.05, 0.03, 0.05, k ? m.black() : M.red(), x + d, 0.685, -0.72, 0.008, false); }); K.label(genset, '12V 200Ah', 0.18, 0.05, x, 0.54, -0.8215, '#f8fafc', '#0f172a', Math.PI); });
  K.tube(genset, [[1.05, 0.69, -0.72], [1.12, 0.74, -0.72], [1.2, 0.69, -0.72]], 0.013, m.black(), 8); K.tube(genset, [[0.85, 0.69, -0.72], [0.65, 0.7, -0.66], [0.45, 0.76, -0.5]], 0.013, M.red()); K.tube(genset, [[1.4, 0.69, -0.72], [1.5, 0.6, -0.78], [1.5, 0.42, -0.8]], 0.013, m.black());

  // ── 隔音罩 (中空，可掀起) ───────────────────────────────────
  const C = grp(genset, true); rbox(C, 4.84, 0.05, 1.86, Y, 0, 2.185, 0, 0.012); box(C, 4.7, 0.03, 1.7, foam, 0, 2.145, 0, false); [-1.6, -0.8, 0, 0.8, 1.6].forEach(x => rbox(C, 0.05, 0.02, 1.8, Y, x, 2.215, 0, 0.006)); [-2.2, 2.2].forEach(x => [-0.75, 0.75].forEach(z => { rbox(C, 0.14, 0.012, 0.1, blk, x, 2.216, z, 0.003); K.torus(C, 0.045, 0.014, blk, x, 2.265, z, 'z', 16); }));
  [-1, 1].forEach(s => {
    const side = new THREE.Group(); side.position.set(0, 0, s * 0.9); side.rotation.y = s > 0 ? 0 : Math.PI; C.add(side);
    rbox(side, 4.8, 0.12, 0.04, Y, 0, 0.46, -0.02, 0.006); rbox(side, 4.8, 0.14, 0.04, Y, 0, 2.09, -0.02, 0.006);
    [-1.4, 0, 1.4].forEach(x => {
      box(side, 1.24, 1.5, 0.02, foam, x, 1.27, -0.045, false); box(side, 1.23, 1.49, 0.01, M.rubber(), x, 1.27, -0.012, false);
      [-1, 1].forEach(q => { const dx = x + q * 0.305; rbox(side, 0.595, 1.46, 0.034, Y, dx, 1.27, 0.008, 0.008); K.louver(side, 0.4, 0.34, dx, 0.8, 0.026, { mat: Y, n: 8 }); [-0.52, 0.52].forEach(y => { cyl(side, 0.014, 0.12, blk, dx + q * 0.29, 1.27 + y, 0.03, null, 10); rbox(side, 0.07, 0.09, 0.006, blk, dx + q * 0.25, 1.27 + y, 0.028, 0.002, false); }); });
      rbox(side, 0.06, 0.2, 0.012, blk, x + 0.06, 1.36, 0.03, 0.005, false); rbox(side, 0.024, 0.13, 0.022, m.alu(), x + 0.06, 1.35, 0.044, 0.005, false); cyl(side, 0.01, 0.012, m.tin(), x + 0.06, 1.43, 0.038, 'z', 10);
    });
    [-2.21, -0.7, 0.7, 2.21].forEach(x => rbox(side, Math.abs(x) > 2 ? 0.38 : 0.16, 1.56, 0.04, Y, x, 1.27, -0.02, 0.006));
    K.warn(side, 0.22, -1.7, 1.75, 0.0265, '⚠ 高溫 / 480 V'); K.label(side, '戴耳罩\nEAR PROTECTION', 0.22, 0.09, 1.1, 1.58, 0.0265, '#1d4ed8', '#fff');
  });
  [[-1, -2.4], [1, 2.4]].forEach(([s, x]) => { const e = new THREE.Group(); e.position.set(x, 1.27, 0); e.rotation.y = s * Math.PI / 2; C.add(e); [-1, 1].forEach(q => { rbox(e, 0.12, 1.76, 0.05, Y, q * 0.84, 0, -0.01, 0.008); rbox(e, 1.6, 0.14, 0.05, Y, 0, q * 0.81, -0.01, 0.008); }); K.louver(e, 1.54, 1.46, 0, 0, -0.01, { mat: iron, n: 17 }); [-0.5, 0, 0.5].forEach(q => rbox(e, 0.025, 1.46, 0.03, iron, q, 0, 0.012, 0.003)); });
  // 控制箱 (+z 側、發電機端)
  const hm = new THREE.Group(); hm.position.set(1.7, 1.42, 0.93); C.add(hm); rbox(hm, 0.72, 0.84, 0.14, M.shell(), 0, 0, 0.05, 0.012); rbox(hm, 0.66, 0.78, 0.012, M.shell(), 0, 0, 0.124, 0.005); rbox(hm, 0.5, 0.36, 0.02, m.black(), 0, 0.17, 0.134, 0.008);
  const lcd = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.3), new THREE.MeshBasicMaterial({ map: APP.textures.generatorScreen })); lcd.position.set(0, 0.17, 0.1455); lcd.userData.dyn = true; hm.add(lcd);
  for (let i = 0; i < 6; i++) rbox(hm, 0.045, 0.028, 0.012, m.duct(), -0.17 + i * 0.068, -0.05, 0.134, 0.004, false); K.selector(hm, -0.2, -0.16, 0.13); K.label(hm, 'OFF AUTO RUN', 0.15, 0.022, -0.2, -0.115, 0.1315); [0x22c55e, 0xfbbf24, 0xef4444].forEach((c, i) => K.button(hm, -0.06 + i * 0.06, -0.16, 0.13, led('grd'[i] + 'g', c))); cyl(hm, 0.05, 0.01, Y, 0.21, -0.18, 0.134, 'z', 24); K.button(hm, 0.21, -0.18, 0.136, M.red(), 0.03); K.label(hm, '緊急停止', 0.12, 0.026, 0.21, -0.255, 0.1315, '#facc15', '#111'); K.handle(hm, -0.31, 0.05, 0.13); K.tube(C, [[1.5, 1.0, 0.98], [1.5, 0.8, 0.96], [1.45, 0.55, 0.93]], 0.022, m.black());
  // 屋頂消音器：鼓身、端蓋、束環、支架、隔熱管、防雨帽
  const U = new THREE.Group(); U.position.set(0, 2.62, 0); C.add(U); cyl(U, 0.33, 2.0, pipe, 0, 0, 0, 'x', 40); [-1, 1].forEach(s => { cyl(U, 0.27, 0.12, pipe, s * 1.04, 0, 0, 'x', 36); cyl(U, 0.345, 0.025, iron, s * 0.99, 0, 0, 'x', 40); K.boltRing(U, s * 1.005, 0, 0, 0.31, 16, 'x', 0.012); });
  [-0.6, 0.6].forEach(x => { K.torus(U, 0.336, 0.014, m.tin(), x, 0, 0, 'x', 36); rbox(U, 0.1, 0.14, 0.5, blk, x, -0.33, 0, 0.01); [-0.25, 0.25].forEach(z => { rbox(U, 0.12, 0.02, 0.12, blk, x, -0.4, z, 0.003); for (let k = 0; k < 3; k++) K.torus(U, 0.03, 0.007, m.tin(), x, -0.36 + k * 0.018, z, 'y', 14); }); });
  cyl(U, 0.1, 0.42, hot, 0.8, -0.38, 0, null, 24); for (let i = 0; i < 9; i++) K.torus(U, 0.112, 0.01, pipe, 0.8, -0.35 + i * 0.01, 0, 'y', 22); flange(U, 0.1, 0.8, -0.395, 0, null);
  cyl(U, 0.1, 0.5, pipe, -0.9, 0.52, 0, null, 26); flange(U, 0.1, -0.9, 0.42, 0, null); const cap = cyl(U, 0.12, 0.014, iron, -0.93, 0.83, 0, null, 24); cap.rotation.z = 0.6; rbox(U, 0.05, 0.03, 0.06, iron, -1.0, 0.77, 0, 0.004);

  // ── 排煙粒子 ──────────────────────────────────────────────
  const S = grp(genset, true); S.userData.raw = true; S.position.set(-0.9, 3.42, 0);
  for (let i = 0; i < 15; i++) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), new THREE.MeshBasicMaterial({ color: 0x334155, transparent: true, opacity: 0, depthWrite: false })); p.position.set(-0.02 + Math.random() * 0.04, -Math.random() * 0.6, -0.02 + Math.random() * 0.04); p.userData = { speedY: 0.016 + Math.random() * 0.02, speedX: -0.004 + Math.random() * 0.008, speedZ: -0.004 + Math.random() * 0.008, growSpeed: 0.008 + Math.random() * 0.012 }; S.add(p); }

  // ── 日用油箱 (−z 側)：防漏盆、油位計、呼吸閥、供油/回油管 ─────────────
  const T = new THREE.Group(); T.position.set(0, 0, -1.55); genset.add(T); rbox(T, 0.92, 0.14, 0.84, blk, 0, 0.07, 0, 0.01); rbox(T, 0.72, 0.98, 0.64, Y, 0, 0.71, 0, 0.03); [0.45, 0.95].forEach(y => rbox(T, 0.735, 0.03, 0.655, Y, 0, y, 0, 0.008)); [-1, 1].forEach(a => [-1, 1].forEach(b => rbox(T, 0.05, 0.12, 0.05, blk, a * 0.32, 0.18, b * 0.28, 0.005)));
  cyl(T, 0.013, 0.7, M.glass(), 0.4, 0.72, 0, null, 12); cyl(T, 0.009, 0.52, std('fuel', 0xc2410c, 0, 0.4), 0.4, 0.63, 0, null, 10); [0.36, 1.08].forEach(y => { cyl(T, 0.018, 0.05, m.tin(), 0.385, y, 0, 'x', 12); K.torus(T, 0.018, 0.004, M.red(), 0.42, y, 0.03, 'z', 12); }); cyl(T, 0.15, 0.02, iron, 0, 1.21, 0, null, 26); K.boltRing(T, 0, 1.225, 0, 0.125, 10, 'y', 0.01);
  cyl(T, 0.035, 0.12, pipe, -0.24, 1.26, -0.2, null, 16); cyl(T, 0.05, 0.03, M.red(), -0.24, 1.33, -0.2, null, 20); K.tube(T, [[0.24, 1.2, 0.2], [0.24, 1.42, 0.2], [0.24, 1.48, 0.13], [0.24, 1.42, 0.07]], 0.016, pipe, 14); K.label(T, '柴油 DIESEL\n990 L', 0.36, 0.15, 0, 0.72, -0.3285, '#facc15', '#111', Math.PI); K.warn(T, 0.2, -0.2, 0.55, -0.3285, '嚴禁煙火', Math.PI);
  [[0.14, 0.24, 0.0], [0.22, 0.24, 0.12]].forEach(([x, y, d]) => { K.tube(T, [[x, y, 0.3], [x, 0.17, 0.42], [x, 0.44, 0.52], [x - 0.3 - d, 0.46, 0.8], [x - 0.6 - d, 0.76, 1.06], [x - 0.6 - d, 0.8, 1.21]], 0.011, M.copper(), 22); rbox(T, 0.05, 0.05, 0.05, m.tin(), x, y, 0.35, 0.008, false); rbox(T, 0.012, 0.012, 0.09, M.red(), x, y + 0.04, 0.37, 0.003, false); });

  Object.assign(genset, { canopyAssembly: C, engineGroup: E, fanGroup: fg, altFanGroup: af, smokeGroup: S });
  return genset;
}
