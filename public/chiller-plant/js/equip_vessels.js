// ═══════════════════════════════════════════════════════════════════
// 容器/換熱器：板式熱交換器、立式分層蓄冷槽 (TES)、隔膜式膨脹槽
// ═══════════════════════════════════════════════════════════════════
const EquipVessels = (() => {
  const { V3 } = PlantKit, K = PlantParts, m = K.m, std = K.std;
  const { finish, worldBox, stub } = EquipMain;
  const { box, rbox, drum, cyl, lathe, torus, tube, hose, bolt, boltRing, label } = K;
  const PM = [-1, 1], TAU = Math.PI * 2;

  // ────────────────────────────────────────────────────────────────
  // 板式熱交換器：固定壓板在局部 +z，接管朝 +z
  // ports: A=局部 x=-pw 欄, B=x=+pw 欄；hi/lo 高低
  // ────────────────────────────────────────────────────────────────
  function plateHX(kit, { id, pos, rotY, W, H, Lp, pw, yLo, yHi, dnA, dnB, type, name }) {
    const g = new THREE.Group();
    g.position.set(...pos); g.rotation.y = rotY || 0;
    const frameM = std('phxFrame', 0x3a5b94, 0.3, 0.42), plateM = std('phxPlate', 0xc3cdd8, 0.85, 0.28), gask = std('phxGasket', 0x14171c, 0, 0.8), st = m.steel(), bt = m.bolt(), dark = m.dark();
    const z0 = Lp / 2, yMid = H / 2 + 0.1, T = 0.1;
    // 壓板 (含吊裝孔、上緣掛耳)
    rbox(g, W, H, T, frameM, 0, yMid, z0, 0.012);
    rbox(g, W * 0.94, H * 0.94, T, frameM, 0, yMid, -z0, 0.012);
    PM.forEach(s => { [z0, -z0].forEach(z => { torus(g, 0.035, 0.012, st, s * W * 0.32, H * 0.985 + 0.1 - (z < 0 ? H * 0.03 : 0) + 0.02, z, 'z', 18); }); });
    // 板片束：不鏽鋼薄板 + 黑色墊片交錯，邊緣露出波紋掛鉤
    const nP = Math.round((Lp - T) / 0.0125), step = (Lp - T) / nP, pw2 = W * 0.86, ph = H * 0.86;
    for (let i = 0; i < nP; i++) { const z = -z0 + T / 2 + (i + 0.5) * step, e = i % 2 ? 0 : 0.012; box(g, pw2 + e, ph, step * 0.4, plateM, 0, yMid, z); box(g, pw2 - 0.024, ph - 0.02, step * 0.6, gask, 0, yMid, z + step / 2, false); }
    [0.36, 0.12, -0.12, -0.36].forEach(k => PM.forEach(s => box(g, 0.006, 0.02, Lp - T, plateM, s * (pw2 / 2 + 0.004), yMid + k * ph, 0, false)));
    // 上導軌 (I 型) / 下導桿 + 後支柱
    const lz = Lp + 0.5, zc = -0.25; rbox(g, 0.1, 0.014, lz, dark, 0, H + 0.155, zc, 0.003); rbox(g, 0.1, 0.014, lz, dark, 0, H + 0.085, zc, 0.003); box(g, 0.012, 0.06, lz, dark, 0, H + 0.12, zc);
    drum(g, 0.032, lz, bt, 0, 0.12, zc, 'z', { s: 24 });
    PM.forEach(s => { drum(g, 0.035, 0.016, st, s * 0.03, H + 0.068, -z0, 'x', { s: 20, sh: false }); }); rbox(g, 0.05, 0.1, 0.03, st, 0, H + 0.04, -z0, 0.004, false);   // 活動壓板滾輪
    const zs = -z0 - 0.42; rbox(g, 0.18, H + 0.18, 0.012, frameM, 0, (H + 0.2) / 2, zs + 0.08, 0.003); rbox(g, 0.18, H + 0.18, 0.012, frameM, 0, (H + 0.2) / 2, zs - 0.08, 0.003); rbox(g, 0.012, H + 0.18, 0.15, frameM, 0, (H + 0.2) / 2, zs, 0.003);
    rbox(g, 0.36, 0.02, 0.32, frameM, 0, 0.012, zs, 0.004); rbox(g, 0.2, 0.014, 0.2, frameM, 0, H + 0.19, zs, 0.004, false); PM.forEach(a => PM.forEach(b => { cyl(g, 0.01, 0.05, bt, a * 0.14, 0.04, zs + b * 0.12, null, 8); bolt(g, a * 0.14, 0.03, zs + b * 0.12, null, 0.018); }));
    // 夾緊螺桿 (兩側 + 上下)：牙桿、螺帽、墊圈、鎖定板
    const rod = (x, y) => {
      cyl(g, 0.019, Lp + 0.42, bt, x, y, -0.04, 'z', 14, true); drum(g, 0.036, 0.008, bt, x, y, z0 + T / 2 + 0.005, 'z', { s: 20, sh: false }); cyl(g, 0.034, 0.034, st, x, y, z0 + T / 2 + 0.027, 'z', 6);
      drum(g, 0.036, 0.008, bt, x, y, -z0 - T / 2 - 0.005, 'z', { s: 20, sh: false }); [0.027, 0.063].forEach(o => cyl(g, 0.034, 0.032, st, x, y, -z0 - T / 2 - o, 'z', 6)); for (let k = 0; k < 7; k++) torus(g, 0.019, 0.0022, st, x, y, -z0 - T / 2 - 0.088 - k * 0.011, 'z', 12);
    };
    PM.forEach(s => { [0.08, 0.25, 0.5, 0.75, 0.92].forEach(f => { const y = 0.1 + H * f; rod(s * (W / 2 + 0.03), y); [z0, -z0].forEach(z => PM.forEach(q => rbox(g, 0.07, 0.016, T, frameM, s * (W / 2 + 0.024), y + q * 0.034, z, 0.003, false))); }); });
    // 底腳 (角鋼 + 錨栓)、滴水盤
    PM.forEach(s => { rbox(g, 0.16, 0.016, 0.3, frameM, s * (W / 2 - 0.1), 0.01, z0, 0.004); rbox(g, 0.16, 0.13, 0.016, frameM, s * (W / 2 - 0.1), 0.07, z0 + T / 2 + 0.008, 0.004); PM.forEach(q => bolt(g, s * (W / 2 - 0.1) + q * 0.045, 0.028, z0 + 0.11, null, 0.016)); });
    rbox(g, W * 0.92, 0.012, Lp + 0.02, m.zinc(), 0, 0.03, -0.06, 0.003); PM.forEach(s => rbox(g, 0.01, 0.045, Lp + 0.02, m.zinc(), s * W * 0.46, 0.045, -0.06, 0.003, false));
    // 接管：補強環 + 雙頭螺栓 + 流體標示
    const nozzles = {};
    const st0 = 0.3;
    [['A', -pw, dnA], ['B', pw, dnB]].forEach(([k, x, dn]) => {
      [['hi', yHi], ['lo', yLo]].forEach(([h, y]) => {
        const P = PLANT_SPEC.PIPE[dn], r = P.od / 2;
        drum(g, r * 1.32, 0.016, st, x, y, z0 + T / 2 + 0.006, 'z', { s: 44, sh: false }); boltRing(g, x, y, z0 + T / 2 + 0.02, r * 1.2, 8, 'z', 0.013);
        stub(g, r, st0, frameM, x, y, z0 + 0.05, 'z', 1);
        nozzles[k + '_' + h] = { p: [x, y, z0 + 0.05 + st0], d: [0, 0, 1], dn };
      });
      [['hi', yHi, -1], ['lo', yLo, 1]].forEach(([h, y, s]) => label(g, `${k === 'A' ? '①' : '②'} ${(k === 'A') === (h === 'hi') ? 'IN' : 'OUT'}`, 0.13, 0.044, x, y + s * (PLANT_SPEC.PIPE[dnA].od * 0.66 + 0.04), z0 + T / 2 + 0.0015, { bg: k === 'A' ? '#0ea5e9' : type === 'PHX' ? '#a855f7' : '#22c55e', fg: '#ffffff' }));
    });
    // 銘牌 + 資料牌
    label(g, id, Math.min(0.62, W * 0.4), 0.13, 0, H, z0 + T / 2 + 0.0015, { bg: '#0f172a', fg: '#ffffff', px: 80 });
    label(g, 'GASKETED PLATE HX\nAISI 316L · EPDM · PN16', 0.34, 0.11, 0, yMid + 0.05, z0 + T / 2 + 0.0015, { bg: '#c7ced6', sub: '#334155' });
    label(g, id, 0.5, 0.11, 0, yMid + H * 0.36, -z0 - T / 2 - 0.0015, { bg: '#0f172a', fg: '#ffffff', px: 80, rotY: Math.PI }); label(g, '⚠ 停機洩壓後始可鬆開螺桿', 0.44, 0.06, W * 0.24, yMid, -z0 - T / 2 - 0.0015, { bg: '#facc15', rotY: Math.PI });
    const res = finish(kit, g, nozzles, [W + 0.3, H + 0.3, Lp + 1.3], [0, (H + 0.3) / 2, 0.05], { type, id, name });
    Object.values(res.nozzles).forEach(n => kit.flange(n.p.clone().addScaledVector(n.d, -0.015), n.d, n.dn));
    const kb = worldBox(g, [-W / 2 - 0.08, 0, -z0 - 0.52], [W / 2 + 0.08, H + 0.2, z0 + 0.1]);
    kit.keepout(kb.min, kb.max, id);
    return res;
  }

  // ────────────────────────────────────────────────────────────────
  // 立式分層蓄冷槽：冷水口在底部 (擴散器)、溫水口在頂部
  // ────────────────────────────────────────────────────────────────
  function tesBody(g, { dia, straight, dn }) {
    const R = dia / 2, y0 = 0.3, hh = dia / 4, Rc = R + 0.06;
    const clad = std('tesClad', 0xb2bcc7, 0.7, 0.36), band = m.alu(), dark = std('tesDark', 0x475569, 0.5, 0.45), noz = std('tesNoz', 0x7b8798, 0.75, 0.35), galv = m.zinc(), st = m.steel(), yel = m.yellow(), bk = m.black();
    const yS = y0 + hh, yE = yS + straight, top = yE + hh;
    // 環形基礎 + 裙座 (人孔、通氣孔、錨栓座)
    lathe(g, [[R - 0.35, 0], [R + 0.5, 0], [R + 0.48, 0.18], [R + 0.46, 0.2], [R - 0.35, 0.2]], m.conc(), 0, 0, 0, null, 64);
    lathe(g, [[R + 0.02, 0.2], [R + 0.02, yS - 0.12]], dark, 0, 0, 0, null, 64); lathe(g, [[R - 0.1, 0.2], [R + 0.2, 0.2], [R + 0.2, 0.22], [R + 0.02, 0.222]], dark, 0, 0, 0, null, 64, false);
    for (let i = 0; i < 20; i++) { const a = (i + 0.5) / 20 * TAU, x = Math.sin(a), z = Math.cos(a), c = new THREE.Group(); c.position.set(x * (R + 0.11), 0.22, z * (R + 0.11)); c.rotation.y = a; g.add(c); PM.forEach(s => rbox(c, 0.012, 0.16, 0.17, dark, s * 0.05, 0.08, 0, 0.003, false)); rbox(c, 0.13, 0.016, 0.18, dark, 0, 0.165, 0, 0.003, false); cyl(c, 0.014, 0.26, m.bolt(), 0, 0.12, 0.01, null, 8); bolt(c, 0, 0.185, 0.01, null, 0.026); }
    const mh = new THREE.Group(); mh.rotation.y = 0.9; g.add(mh); drum(mh, 0.2, 0.02, dark, 0, 0.52, R + 0.03, 'z', { s: 32, sh: false }); drum(mh, 0.16, 0.024, m.hole(), 0, 0.52, R + 0.032, 'z', { s: 32, sh: false });
    // 保溫外殼：每層鋁皮 (上下摺邊) + 縱向搭接縫 + 束帶
    const nL = 5, dy = straight / nL;
    for (let i = 0; i < nL; i++) {
      const y = yS + i * dy; lathe(g, [[Rc + 0.004, 0], [Rc + 0.004, 0.03], [Rc, 0.04], [Rc, dy]], clad, 0, y, 0, null, 72);
      for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + i * 0.7 + 0.35, o = rbox(g, 0.05, dy - 0.02, 0.008, clad, Math.sin(a) * (Rc + 0.001), y + dy / 2, Math.cos(a) * (Rc + 0.001), 0.003, false); o.rotation.y = a; for (let q = 0; q < 7; q++) bolt(g, Math.sin(a) * (Rc + 0.006), y + 0.08 + q * (dy - 0.16) / 6, Math.cos(a) * (Rc + 0.006), null, 0.006); }
      [0.25, 0.75].forEach(f => { lathe(g, [[Rc, -0.01], [Rc + 0.004, -0.009], [Rc + 0.004, 0.009], [Rc, 0.01]], band, 0, y + dy * f, 0, null, 72, false); const a = 1.25 + i * 0.2; rbox(g, 0.07, 0.03, 0.012, st, Math.sin(a) * (Rc + 0.008), y + dy * f, Math.cos(a) * (Rc + 0.008), 0.003, false).rotation.y = a; });
    }
    const dome = (s, y) => { const p = []; for (let i = 0; i <= 14; i++) { const t = i / 14 * Math.PI / 2; p.push([Rc * Math.cos(t), s * hh * Math.sin(t)]); } if (s < 0) p.reverse(); p[s < 0 ? 0 : 14][0] = 0; return lathe(g, p, clad, 0, y, 0, null, 72); };
    dome(-1, yS); dome(1, yE);
    for (let k = 0; k < 12; k++) { const p = [], a = k / 12 * TAU; for (let i = 0; i <= 8; i++) { const t = 0.02 + i / 8 * 1.25; p.push([Math.sin(a) * (Rc + 0.002) * Math.cos(t), yE + (hh + 0.002) * Math.sin(t), Math.cos(a) * (Rc + 0.002) * Math.cos(t)]); } hose(g, p, 0.007, band, 12); }   // 頂蓋瓜瓣接縫
    // 分層溫度感測器陣列 (南側) + 導線管 + 接線箱
    const xt = 0.45, zt = Math.sqrt(Rc * Rc - xt * xt);
    for (let i = 0; i < 9; i++) {
      const y = yS + 0.3 + i * (straight - 0.6) / 8;
      cyl(g, 0.026, 0.02, st, xt, y, zt + 0.004, 'z', 16); cyl(g, 0.011, 0.12, noz, xt, y, zt + 0.06, 'z', 10); drum(g, 0.032, 0.06, std('tesTT', 0x2196c9, 0.2, 0.45), xt, y, zt + 0.145, 'z', { s: 20, sh: false }); drum(g, 0.035, 0.012, m.alu(), xt, y, zt + 0.178, 'z', { s: 20, sh: false }); cyl(g, 0.007, 0.1, bk, xt + 0.05, y, zt + 0.14, 'x', 8);
      label(g, `T${9 - i}`, 0.06, 0.035, xt - 0.085, y, Math.sqrt(Rc * Rc - (xt - 0.085) ** 2) + 0.006, { bg: '#0f172a', fg: '#7dd3fc' });
    }
    cyl(g, 0.014, straight - 0.2, galv, xt + 0.11, (yS + yE) / 2 - 0.15, Math.sqrt(Rc * Rc - (xt + 0.11) ** 2) + 0.08, null, 10); rbox(g, 0.24, 0.32, 0.1, m.cab(), xt + 0.11, yS + 0.06, zt + 0.05, 0.008); rbox(g, 0.22, 0.3, 0.012, m.cab(), xt + 0.11, yS + 0.06, zt + 0.103, 0.004, false);
    // 液位/壓力錶
    [[-0.5, yS + 0.95]].forEach(([x, y]) => { const z = Math.sqrt(Rc * Rc - x * x); cyl(g, 0.01, 0.12, m.brass(), x, y, z + 0.05, 'z', 10); K.dial(g, 0.07, x, y, z + 0.115); });
    // 爬梯 (北側) + 護籠 + 頂部平台
    const zl = -R - 0.22, yL = top + 0.05, cage = 0.36;
    PM.forEach(s => { rbox(g, 0.05, yL - 0.2, 0.014, galv, s * 0.22, (yL + 0.2) / 2, zl, 0.003); for (let y = 1.2; y < yE; y += 1.5) rbox(g, 0.014, 0.05, 0.18, galv, s * 0.22, y, zl + 0.09, 0.003, false); });
    for (let y = 0.45; y < yL; y += 0.3) cyl(g, 0.011, 0.44, galv, 0, y, zl, 'x', 8);
    for (let y = 2.3; y < yL + 1; y += 0.75) { const o = torus(g, cage, 0.009, galv, 0, y, zl, 'y', 24, Math.PI); o.rotation.x = -Math.PI / 2; }
    for (let k = 0; k < 5; k++) { const a = (k + 0.5) / 5 * Math.PI; rbox(g, 0.03, yL + 0.95 - 2.3, 0.006, galv, Math.cos(a) * cage, (yL + 0.95 + 2.3) / 2, zl - Math.sin(a) * cage, 0.002, false).rotation.y = Math.PI / 2 - a + Math.PI; }
    PM.forEach(s => { cyl(g, 0.017, 1.05, galv, s * 0.3, yL + 0.52, zl + 0.06, null, 10); });
    const px = 1.3, pz0 = zl + 0.06, pz1 = -0.25, pl = pz1 - pz0, pzc = (pz0 + pz1) / 2;
    for (let i = 0; i < 26; i++) box(g, 0.005, 0.03, pl, galv, -px / 2 + (i + 0.5) * px / 26, yL, pzc, false); for (let i = 0; i < 9; i++) box(g, px, 0.02, 0.006, galv, 0, yL, pz0 + (i + 0.5) * pl / 9, false);
    PM.forEach(s => { rbox(g, 0.05, 0.08, pl, galv, s * px / 2, yL - 0.01, pzc, 0.004); rbox(g, px, 0.08, 0.05, galv, 0, yL - 0.01, s < 0 ? pz0 : pz1, 0.004); });
    PM.forEach(s => { [pz0, pzc, pz1].forEach(z => cyl(g, 0.019, 1.05, yel, s * px / 2, yL + 0.52, z, null, 10, true)); [0.55, 1.05].forEach(h => cyl(g, 0.017, pl, yel, s * px / 2, yL + h, pzc, 'z', 10, true)); box(g, 0.006, 0.1, pl, yel, s * px / 2, yL + 0.07, pzc, false); cyl(g, 0.02, 0.5, galv, s * 0.5, yL - 0.26, pz0 + 0.12, null, 8, true); cyl(g, 0.02, 0.62, galv, s * 0.5, yL - 0.32, pz0 + 0.5, null, 8); }); [0.55, 1.05].forEach(h => cyl(g, 0.017, px, yel, 0, yL + h, pz1, 'x', 10, true)); box(g, px, 0.1, 0.006, yel, 0, yL + 0.07, pz1, false);
    PM.forEach(s => cyl(g, 0.017, px / 2 - 0.3, yel, s * (px / 2 + 0.3) / 2, yL + 1.05, pz0, 'x', 10));
    // 頂部人孔、呼吸閥、洩壓閥、吊耳
    drum(g, 0.24, 0.22, noz, 0.0, top - 0.02, 0.32, null, { s: 36 }); drum(g, 0.31, 0.028, noz, 0, top + 0.09, 0.32, null, { s: 40 }); drum(g, 0.31, 0.028, noz, 0, top + 0.12, 0.32, null, { s: 40 }); boltRing(g, 0, top + 0.142, 0.32, 0.275, 16, 'y', 0.016); torus(g, 0.05, 0.01, st, 0, top + 0.15, 0.32, 'z', 16);
    tube(g, [[0.55, top - 0.14, 0.1], [0.55, top + 0.18, 0.1], [0.68, top + 0.18, 0.1], [0.68, top + 0.06, 0.1]], 0.032, noz, 0.055); lathe(g, [[0.02, 0], [0.034, 0.015], [0.034, 0.07], [0.025, 0.085], [0.025, 0.16], [0, 0.165]], m.brass(), -0.55, top - 0.09, 0.1, null, 16, false); drum(g, 0.03, 0.02, m.red(), -0.55, top + 0.085, 0.1, null, { s: 14, sh: false });
    PM.forEach(s => { const a = Math.PI / 2 + s * 0.6, x = Math.sin(a) * R * 0.8, z = Math.cos(a) * R * 0.8; K.slab(g, [[-0.08, -0.06], [0.08, -0.06], [0.05, 0.1], [-0.05, 0.1]], 0.025, noz, x, yE + hh * 0.62, z, false).rotation.y = a + Math.PI / 2; });
    // 接管：皆朝 +x (機房側)。冷水口在底部 (z=0)、溫水口在頂部；殼面補強板 + 保溫收邊
    const r = PLANT_SPEC.PIPE[dn].od / 2, stl = 0.3;
    [[yS + 0.3, '冷水 COLD', '#0ea5e9'], [yE - 0.3, '溫水 WARM', '#ef4444']].forEach(([y, t, c]) => {
      drum(g, r, stl + 0.05, noz, R + stl / 2 - 0.025, y, 0, 'x', { s: 32 }); lathe(g, [[r + 0.085, 0], [r + 0.075, 0.02], [r + 0.004, 0.05]], band, Rc - 0.012, y, 0, 'x', 36, false); boltRing(g, Rc + 0.008, y, 0, r + 0.06, 8, 'x', 0.007);
      const a = Math.PI / 2 - 0.42; label(g, t, 0.36, 0.09, Math.sin(a) * (Rc + 0.007), y, Math.cos(a) * (Rc + 0.007), { bg: c, fg: '#ffffff', rotY: a, curve: Rc });
    });
  }
  function tes(kit, { id, pos, dia, straight, dn }) {
    const g = new THREE.Group();
    g.position.set(...pos);
    const R = dia / 2, y0 = 0.3, hh = dia / 4;   // 2:1 橢圓封頭高度 = D/4
    const yS = y0 + hh, yE = yS + straight;
    g.add(K.template(['tes', dia, straight, dn].join('_'), t => tesBody(t, { dia, straight, dn })));
    // 槽號 (南側與西側各一)
    const Rl = R + 0.068, vol = PLANT_SPEC.design().tesUnitVol.toFixed(0);
    [-0.2, -1.6].forEach(a => label(g, `${id}\n分層蓄冷槽 ${vol} m³`, 1.3, 0.56, Math.sin(a) * Rl, yS + straight * 0.62, Math.cos(a) * Rl, { bg: '#0f2a4a', fg: '#ffffff', sub: '#7dd3fc', rotY: a, curve: Rl, px: 130 }));
    // 接管：皆朝 +x (機房側)。冷水口在底部 (z=0)、溫水口在頂部
    const yCold = yS + 0.3, yWarm = yE - 0.3, xTip = R + 0.3;
    const nozzles = {
      Cold: { p: [xTip, yCold, 0], d: [1, 0, 0], dn },
      Warm: { p: [xTip, yWarm, 0], d: [1, 0, 0], dn },
    };
    const res = finish(kit, g, nozzles, [dia + 0.6, yE + hh + 0.4, dia + 0.6], [0, (yE + hh + 0.4) / 2, 0],
      { type: 'TESTank', id, name: `${id} 室外立式分層蓄冷槽 (${PLANT_SPEC.design().tesUnitVol.toFixed(0)} m³)` });
    Object.values(res.nozzles).forEach(n => kit.flange(n.p.clone().addScaledVector(n.d, -0.015), n.d, n.dn));
    kit.keepout(V3(pos[0] - R - 0.08, 0, pos[2] - R - 0.26), V3(pos[0] + R + 0.08, yE + hh + 0.25, pos[2] + R + 0.08), id);
    res.levels = { yCold: pos[1] + yCold, yWarm: pos[1] + yWarm };
    return res;
  }

  // ────────────────────────────────────────────────────────────────
  // 隔膜式膨脹槽 (系統接口在底側, 朝 +x)
  // ────────────────────────────────────────────────────────────────
  function expansionTank(kit, { id, pos, name, color }) {
    const g = new THREE.Group();
    g.position.set(...pos);
    const shell = std('exp' + color, color, 0.25, 0.36), dark = m.dark(), br = m.brass(), st = m.steel();
    const R = 0.38, H = 1.3, yb = 0.35;
    // 殼體 (碟形封頭一體車削) + 環焊道 + 隔膜法蘭
    const p = []; for (let i = 0; i <= 10; i++) { const t = (1 - i / 10) * Math.PI / 2; p.push([i ? R * Math.cos(t) : 0, yb - R * 0.45 * Math.sin(t)]); } for (let i = 0; i <= 10; i++) { const t = i / 10 * Math.PI / 2; p.push([i < 10 ? R * Math.cos(t) : 0, yb + H + R * 0.45 * Math.sin(t)]); }
    lathe(g, p, shell, 0, 0, 0, null, 56); [yb + 0.01, yb + H - 0.01].forEach(y => torus(g, R, 0.005, shell, 0, y, 0, 'y', 56));
    const yf = yb + H * 0.55; [-0.017, 0.017].forEach(o => lathe(g, [[R, -0.014], [R + 0.045, -0.014], [R + 0.05, -0.009], [R + 0.05, 0.009], [R + 0.045, 0.014], [R, 0.014]], shell, 0, yf + o, 0, null, 56)); PM.forEach(s => boltRing(g, 0, yf + s * 0.038, 0, R + 0.028, 20, 'y', 0.012));
    // 三支角鋼腳 + 底板
    [0, 1, 2].forEach(i => { const a = i / 3 * TAU + Math.PI, x = Math.cos(a), z = Math.sin(a), o = new THREE.Group(); o.position.set(x * (R - 0.03), 0, z * (R - 0.03)); o.rotation.y = -a; g.add(o); rbox(o, 0.008, yb + 0.18, 0.08, dark, 0.036, (yb + 0.18) / 2, 0, 0.002); rbox(o, 0.05, yb - 0.02, 0.008, dark, 0.01, yb / 2, 0, 0.002); rbox(o, 0.13, 0.012, 0.13, dark, 0.02, 0.008, 0, 0.003); PM.forEach(s => bolt(o, 0.04, 0.02, s * 0.042, null, 0.011)); });
    // 頂部：充氣閥 (附護蓋)、吊耳
    const yt = yb + H + R * 0.45; cyl(g, 0.05, 0.02, shell, 0, yt, 0, null, 24); cyl(g, 0.012, 0.07, br, 0, yt + 0.04, 0, null, 10); drum(g, 0.017, 0.035, br, 0, yt + 0.085, 0, null, { s: 6, sh: false }); lathe(g, [[0.034, 0], [0.034, 0.05], [0.026, 0.06], [0, 0.062]], m.black(), 0.0, yt + 0.06, 0, null, 18, false);
    PM.forEach(s => { K.slab(g, [[-0.05, -0.03], [0.05, -0.03], [0.03, 0.06], [-0.03, 0.06]], 0.012, shell, s * 0.2, yb + H + 0.16, 0, false); cyl(g, 0.016, 0.014, m.hole(), s * 0.2, yb + H + 0.185, 0, 'z', 14); });
    // 銘牌、壓力錶
    label(g, `${id}\nDIAPHRAGM TANK · PN10`, 0.4, 0.14, 0, yb + H * 0.8, R + 0.003, { bg: '#0f172a', fg: '#ffffff', sub: '#cbd5e1', curve: R + 0.003, px: 80 }); label(g, `${id}\nDIAPHRAGM TANK · PN10`, 0.4, 0.14, R + 0.003, yb + H * 0.8, 0, { bg: '#0f172a', fg: '#ffffff', sub: '#cbd5e1', curve: R + 0.003, px: 80, rotY: Math.PI / 2 });
    label(g, 'MAX 10 bar · 99 °C', 0.2, 0.05, 0, yb + H * 0.35, R + 0.003, { bg: '#c7ced6', curve: R + 0.003 });
    // 系統接口 DN50 (底部 → 側出 +x)：彎管 + 三通 + 排污閥 + 錶
    const r = PLANT_SPEC.PIPE[50].od / 2;
    lathe(g, [[r + 0.03, 0], [r + 0.03, 0.02], [r + 0.004, 0.03]], st, 0, yb - R * 0.45 - 0.035, 0, null, 24, false); tube(g, [[0, yb - R * 0.45 + 0.02, 0], [0, 0.14, 0], [0.5, 0.14, 0]], r, st, 0.05);
    cyl(g, 0.012, 0.12, br, 0.3, 0.14, 0.07, 'z', 10); drum(g, 0.02, 0.04, br, 0.3, 0.14, 0.13, 'z', { s: 12, sh: false }); box(g, 0.012, 0.06, 0.012, m.red(), 0.3, 0.175, 0.13, false);
    cyl(g, 0.008, 0.12, br, 0.41, 0.22, 0, null, 8); K.dial(g, 0.045, 0.41, 0.31, 0);
    const nozzles = { Sys: { p: [0.5, 0.14, 0], d: [1, 0, 0], dn: 50 } };
    const res = finish(kit, g, nozzles, [1.0, 2.2, 1.0], [0, 1.1, 0], { type: 'ExpansionTank', id, name });
    kit.flange(res.nozzles.Sys.p.clone().addScaledVector(res.nozzles.Sys.d, -0.01), res.nozzles.Sys.d, 50);
    kit.keepout(V3(pos[0] - R, 0.2, pos[2] - R), V3(pos[0] + R, yb + H + 0.2, pos[2] + R), id);
    return res;
  }

  return { plateHX, tes, expansionTank };
})();
