// 機櫃（取代 createRack 的呼叫，原函式保留）。局部座標：-Z 正面（冷通道）、+Z 背面（熱通道），y 以櫃中心為 0
// 同型機櫃共用幾何，只有托盤是 InstancedMesh（供拆解圖逐層抬升）
Object.assign(DTC, {
  // ── 面板貼圖 ──
  _rackFaces() {
    const U = 92, W = 1100, F = WSKit.FONT, std = { metalness: 0.45, roughness: 0.42 };
    // 兩倍解析度繪製；同一張圖兼作凹凸貼圖（深色孔洞與縫隙往內陷）
    const K = { texMat: (k, w, h, draw, o) => { const m = WSKit.texMat(k, w * 2, h * 2, g => { g.scale(2, 2); draw(g); }, o); m.bumpMap = m.map; m.bumpScale = 0.0012; return m; } };
    const gold = g => { const q = g.createLinearGradient(0, 0, 0, 200); q.addColorStop(0, '#c3b190'); q.addColorStop(1, '#a8966f'); return q; };
    const rr = (g, x, y, w, h, c, r = 4) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
    const honey = (g, x, y, w, h, c = '#1c1b18') => {
      g.fillStyle = c;
      for (let j = 0, yy = y; yy < y + h - 4; yy += 9, j++) for (let xx = x + (j % 2 ? 5 : 0); xx < x + w - 4; xx += 10) { g.beginPath(); g.arc(xx + 4, yy + 4, 3.6, 0, 7); g.fill(); }
    };
    const txt = (g, t, x, y, s, c, al = 'left', w = 700) => { g.fillStyle = c; g.font = `${w} ${s}px ${F}`; g.textAlign = al; g.textBaseline = 'middle'; g.fillText(t, x, y); };
    const edge = g => { g.fillStyle = gold(g); g.fillRect(0, 0, W, U); g.strokeStyle = '#6f6149'; g.lineWidth = 3; g.strokeRect(1, 1, W - 2, U - 2); };

    // 運算托盤：蜂巢孔 + E1.S 硬碟 + OSFP + 管理埠
    K.texMat('rkCompute', W, U, g => {
      edge(g); honey(g, 70, 10, 150, 72); honey(g, 840, 10, 180, 72);
      for (let i = 0; i < 8; i++) { rr(g, 236 + i * 30, 12, 25, 68, '#2a2c30'); rr(g, 240 + i * 30, 18, 17, 34, '#4a4e55'); rr(g, 245 + i * 30, 62, 7, 7, '#76b900', 3); }
      [14, 50].forEach(y => { for (let i = 0; i < 4; i++) { rr(g, 494 + i * 62, y, 54, 30, '#15171a'); rr(g, 499 + i * 62, y + 5, 44, 20, '#3b3f46'); } });
      rr(g, 756, 14, 40, 30, '#15171a'); rr(g, 756, 52, 24, 12, '#15171a'); rr(g, 786, 52, 24, 12, '#15171a'); rr(g, 812, 16, 14, 14, '#e8e8e8', 7); rr(g, 816, 20, 6, 6, '#76b900', 3);
    }, std);
    K.texMat('rkNvl', W, U, g => {
      edge(g); honey(g, 70, 10, 330, 72); honey(g, 700, 10, 320, 72); rr(g, 420, 20, 50, 34, '#15171a'); rr(g, 478, 20, 50, 34, '#15171a');
      txt(g, 'NVLink', 545, 38, 26, '#2b2418'); txt(g, 'SWITCH', 545, 64, 17, '#4b4130'); for (let i = 0; i < 3; i++) rr(g, 424 + i * 20, 66, 10, 10, '#76b900', 5);
    }, std);
    const shelf = (key, n, accent, lab) => K.texMat(key, W, U * 3, g => {
      g.fillStyle = '#23272d'; g.fillRect(0, 0, W, U * 3); const w = (W - 60) / n;
      for (let i = 0; i < n; i++) {
        const x = 30 + i * w; rr(g, x + 4, 12, w - 8, U * 3 - 24, '#343a42', 6); honey(g, x + 16, 24, w - 34, 130, '#0d0f12');
        rr(g, x + 16, 236, 10, 10, '#4ade80', 5); txt(g, lab, x + w - 18, 242, 20, '#cbd5e1', 'right');
      }
      rr(g, 0, 0, W, 8, accent);
    }, std);
    shelf('rkPsu', 6, '#b45309', '18.3 kW'); shelf('rkBbu', 6, '#1d4ed8', 'BBU'); shelf('rkCap', 4, '#7c3aed', 'E-CAP');
    const ports = (g, x0, y, n, gx) => { for (let i = 0; i < n; i++) { rr(g, x0 + i * gx, y, gx - 4, 30, '#0c0e11', 3); rr(g, x0 + i * gx + 3, y + 4, gx - 10, 20, '#454b54', 2); rr(g, x0 + i * gx + gx / 2 - 4, y + (y < U ? 34 : -8), 5, 5, i % 7 ? '#4ade80' : '#fbbf24', 2); } };
    K.texMat('rkSpec', W, U * 2, g => { g.fillStyle = '#2b3037'; g.fillRect(0, 0, W, U * 2); ports(g, 60, 34, 32, 29); ports(g, 60, 110, 32, 29); rr(g, 1002, 30, 60, 26, '#15171a'); rr(g, 0, 0, W, 7, '#76b900'); }, std);
    K.texMat('rkMgmt', W, U, g => { g.fillStyle = '#2b3037'; g.fillRect(0, 0, W, U); for (let j = 0; j < 2; j++) for (let i = 0; i < 24; i++) rr(g, 60 + i * 34, 14 + j * 34, 27, 26, '#0c0e11', 2); for (let i = 0; i < 4; i++) rr(g, 900 + i * 40, 30, 34, 26, '#454b54'); }, std);
    K.texMat('rkPatch', W, U, g => { g.fillStyle = '#1a1d22'; g.fillRect(0, 0, W, U); for (let i = 0; i < 24; i++) { rr(g, 50 + i * 42, 16, 36, 50, '#33383f', 3); rr(g, 55 + i * 42, 22, 26, 16, '#17a8b8', 2); rr(g, 55 + i * 42, 43, 26, 16, '#17a8b8', 2); } }, std);
    K.texMat('rkBlank', W, U, g => { g.fillStyle = '#25292f'; g.fillRect(0, 0, W, U); g.strokeStyle = '#14171b'; g.lineWidth = 3; g.strokeRect(0, 0, W, U); for (let i = 0; i < 22; i++) rr(g, 70 + i * 44, 40, 32, 10, '#14171b', 5); }, std);
    K.texMat('rkBrk', W, U * 3, g => {
      g.fillStyle = '#3a4048'; g.fillRect(0, 0, W, U * 3); rr(g, 40, 24, 340, 228, '#0b1220', 8);
      txt(g, '800 VDC', 210, 78, 52, '#38bdf8', 'center', 800); txt(g, 'BUS A ● BUS B ●', 210, 140, 30, '#4ade80', 'center'); txt(g, 'BBU / E-CAP', 210, 196, 30, '#e2e8f0', 'center');
      for (let i = 0; i < 4; i++) { rr(g, 440 + i * 155, 40, 120, 180, '#15181c', 8); rr(g, 480 + i * 155, 80, 40, 90, i < 2 ? '#1769c2' : '#c22f2a', 6); txt(g, 'Q' + (i + 1), 500 + i * 155, 242, 24, '#e5e7eb', 'center'); }
    }, std);
    K.texMat('rkFan', W, U * 2, g => {
      g.fillStyle = '#20242a'; g.fillRect(0, 0, W, U * 2);
      for (let i = 0; i < 6; i++) {
        const x = 130 + i * 168, y = U; rr(g, x - 76, 10, 152, 164, '#2f353d', 6); g.strokeStyle = '#8b939c'; g.lineWidth = 3;
        [66, 50, 34, 18].forEach(r => { g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); }); g.beginPath(); g.moveTo(x - 66, y); g.lineTo(x + 66, y); g.moveTo(x, y - 66); g.lineTo(x, y + 66); g.stroke();
      }
    }, std);
  },

  // ── 同型機櫃的共用幾何 ──
  _rackProto(type) {
    const K = WSKit, L = this.VR_LAYOUT, R = L.rack, w = R.w, h = R.h, d = R.d, M = L.manifold, rb = L.tcs.branchR;
    const W0 = 1100, u = 0.0444, y0 = -h / 2 + 0.075, tw = 0.528, zf = -d / 2 + 0.05, td = 0.94, zb = zf + td, top = 42;
    const B = new K.Batch(), trays = [], Y = n => y0 + n * u, seq = (n, f) => [...Array(n).keys()].map(f);

    // 骨架：折彎立柱、上下框、側撐、EIA 導軌、腳輪、正面兩側理線槽
    [-1, 1].forEach(a => [-1, 1].forEach(b => {
      B.box('wsFrame', 0.034, h - 0.06, 0.05, a * (w / 2 - 0.017), 0, b * (d / 2 - 0.025)).box('wsZinc', 0.006, h - 0.16, 0.03, a * (w / 2 - 0.036), 0, b * (d / 2 - 0.07));
      B.cyl('wsBlack', 0.028, 0.022, a * (w / 2 - 0.07), -h / 2 + 0.028, b * (d / 2 - 0.12), 'x', 14).cyl('wsZinc', 0.009, 0.05, a * (w / 2 - 0.05), -h / 2 + 0.025, b * (d / 2 - 0.05), 'y', 8);
    }));
    [-h / 2 + 0.05, h / 2 - 0.03].forEach(y => {
      [-1, 1].forEach(b => B.box('wsFrame', w, 0.04, 0.05, 0, y, b * (d / 2 - 0.025))); [-1, 1].forEach(a => B.box('wsFrame', 0.034, 0.04, d, a * (w / 2 - 0.017), y, 0));
    });
    [-0.35, 0.35].forEach(y => [-1, 1].forEach(a => B.box('wsFrame', 0.02, 0.03, d - 0.1, a * (w / 2 - 0.012), y, 0)));
    [-1, 1].forEach(a => [-1, 1].forEach(b => [-1, 1].forEach(c => {
      if (b > 0) B.box('wsFrame', 0.05, 0.05, 0.004, a * (w / 2 - 0.045), c > 0 ? h / 2 - 0.066 : -h / 2 + 0.086, b * (d / 2 - 0.004)); [0, 1].forEach(k => B.cyl('wsZinc', 0.0045, 0.004, a * (w / 2 - 0.017 - (b > 0 ? k * 0.036 : 0)), (c > 0 ? h / 2 - 0.066 : -h / 2 + 0.086) + c * k * 0.014, b * (d / 2 + 0.0005), 'z', 10));
    })));
    B.geo('wsGreen', K.sweep([[-w / 2 + 0.05, -h / 2 + 0.09, d / 2 - 0.05], [-w / 2 + 0.05, -h / 2 + 0.13, d / 2 - 0.03], [-w / 2 + 0.02, -h / 2 + 0.17, d / 2 - 0.045]], 0.004, { bend: 0.03, seg: 6, steps: 5 })).cyl('wsBrass', 0.007, 0.012, -w / 2 + 0.05, -h / 2 + 0.085, d / 2 - 0.05, 'y', 8);      // 接地
    seq(47, i => [-1, 1].forEach(a => B.box('wsBlack', 0.008, 0.008, 0.002, a * (w / 2 - 0.026), Y(i) + u / 2, -d / 2 - 0.0005)));
    [-1, 1].forEach(a => B.box('wsBlack', 0.006, top * u, 0.03, a * 0.276, Y(top / 2), -d / 2 + 0.015));
    B.box('wsFrame', 0.02, h - 0.1, 0.02, w / 2 + 0.01, 0, -d / 2 + 0.02).box('wsFrame', 0.02, h - 0.1, 0.02, w / 2 + 0.01, 0, d / 2 - 0.02);      // 併櫃密封條
    // 其餘模組（電源架/管理交換器/盲板…）：同面板的併成一種「托盤」，拆解時一起抬升
    const mods = {}, deps = {}, face = (mk, n, k) => (mods[mk] = mods[mk] || { k, ns: [] }).ns.push(n), body = (mk, n, k, dep = td) => { deps[n] = [mk, dep]; };
    // 熱插拔模組前面板：凸緣框 + 門型把手 + 彩色退扣
    const grips = (T, n, gap, y = -0.02, k = 3, mk = 'wsOrange') => seq(n, i => {
      const x = -tw / 2 + 0.0145 + gap * (i + 0.5), H = k * u - 0.02, W = gap - 0.007, z = zf - 0.006;
      [-1, 1].forEach(a => T.box('wsDark', 0.003, H, 0.006, x + a * W / 2, 0, z).box('wsDark', W, 0.003, 0.006, x, a * H / 2, z));
      [-1, 1].forEach(a => T.box('wsZinc', 0.006, 0.006, 0.02, x + a * W * 0.27, y - 0.012, zf - 0.014)); T.cyl('wsZinc', 0.0042, W * 0.6, x, y - 0.012, zf - 0.024, 'x', 8);
      T.box(mk, W * 0.2, 0.007, 0.008, x + W * 0.33, y - 0.03, z - 0.003);
    });
    const pan = T => { T.box('wsDark', tw - 0.012, 0.036, 0.002, 0, -0.001, zf + td - 0.001); T.box('wsTray', tw - 0.01, 0.0015, td, 0, -0.0195, zf + td / 2); [-1, 1].forEach(a => T.box('wsTray', 0.0015, 0.038, td, a * (tw / 2 - 0.006), -0.001, zf + td / 2)); };
    const blind = T => [['wsBlue', -1], ['wsRed', 1]].forEach(([mk, a]) => T.cyl('wsSteel', 0.011, 0.05, a * M.xOffset, 0.004, zb + 0.02, 'z', 12).cyl(mk, 0.0125, 0.008, a * M.xOffset, 0.004, zb + 0.012, 'z', 12));
    const link = (T, a, b) => T.cyl('wsBlue', 0.0065, zb - a, -M.xOffset, 0.01, (zb + a) / 2, 'z', 8).cyl('wsRed', 0.0065, zb - b, M.xOffset, 0.01, (zb + b) / 2, 'z', 8);
    // 托盤兩側退出扳手：底座 + 斜臂 + 指扣
    const ears = T => [-1, 1].forEach(a => T.box('wsSteel', 0.014, 0.034, 0.008, a * (tw / 2 - 0.012), 0, zf - 0.006).box('wsSteel', 0.0045, 0.026, 0.024, a * (tw / 2 - 0.0165), 0, zf - 0.02).box('wsDark', 0.012, 0.022, 0.004, a * (tw / 2 - 0.0135), 0, zf - 0.033).cyl('wsZinc', 0.0025, 0.036, a * (tw / 2 - 0.0085), 0, zf - 0.011, 'y', 6));

    if (type === 'compute') {
      [0, 3, 33, 36].forEach(n => { body('wsDark', n, 3); face('rkPsu', n, 3); });   // 110 kW × 4 (3+1)
      [39, 40].forEach(n => { body('wsDark', n, 1, 0.45); face('rkMgmt', n, 1); }); face('rkBlank', 41, 1);

      const T = new K.Batch(); pan(T);                                    // 運算托盤 ×18
      T.box('wsGold', tw, 0.041, 0.005, 0, 0, zf).plane('rkCompute', tw, 0.041, 0, 0, zf - 0.0032, Math.PI); ears(T);
      seq(8, i => { const x = tw / 2 - (248.5 + i * 30) / W0 * tw; T.box('wsDark', 0.0118, 0.031, 0.004, x, 0, zf - 0.005).box('wsZinc', 0.0075, 0.015, 0.002, x, 0.005, zf - 0.008).box('wsGreen', 0.006, 0.003, 0.002, x, -0.0105, zf - 0.008); });      // E1.S 硬碟托架
      seq(4, i => T.box('wsSteel', 0.0275, 0.0305, 0.004, 0.0135 - i * 0.0298, 0, zf - 0.005));                                                                       // OSFP 籠
      T.box('wsBlack', 0.017, 0.012, 0.003, tw / 2 - 776 / W0 * tw, 0.0075, zf - 0.0045).cyl('wsWhite', 0.0032, 0.004, tw / 2 - 819 / W0 * tw, 0.0103, zf - 0.005, 'z', 12);
      [0, 1, 2, 3].forEach(i => {
        const x = 0.0135 - i * 0.0298, z = zf - 0.014, a = i < 2 ? 1 : -1;
        T.box('wsZinc', 0.018, 0.011, 0.024, x, 0.0075, z).box('wsPaint', 0.012, 0.004, 0.02, x, 0.0155, z - 0.018);
        T.geo('wsBlack', K.sweep(null, 0.0032, { curve: { c: new THREE.CubicBezierCurve3(K.V(x, 0.0075, z - 0.01), K.V(x, 0.0075, z - 0.055), K.V(a * 0.2, i * 0.002, z - 0.06), K.V(a * 0.272, -0.004 + i * 0.002, -d / 2 + 0.004)), n: 10 }, seg: 5 }));
      });
      T.box('wsPcb', tw - 0.05, 0.002, 0.5, 0, -0.015, 0);
      [-0.125, 0.125].forEach(x => {
        [-0.13, 0.03].forEach(z => { T.box('wsCopper', 0.1, 0.006, 0.1, x, -0.009, z).box('wsSteel', 0.092, 0.009, 0.092, x, -0.0015, z); [-0.03, 0.03].forEach(q => T.cyl('wsBrass', 0.006, 0.012, x + q, 0.008, z, 'y', 8)); });
        T.box('wsCopper', 0.08, 0.005, 0.08, x, -0.0095, 0.17).box('wsSteel', 0.072, 0.008, 0.072, x, -0.003, 0.17);
        [-1, 1].forEach(a => seq(4, k => T.box(k % 2 ? 'wsDark' : 'wsPaint', 0.006, 0.014, 0.07, x + a * (0.055 + k * 0.011), -0.007, 0.17)));
        T.cyl('wsBlue', 0.0045, 0.42, x - 0.03, 0.013, 0.05, 'z', 8).cyl('wsRed', 0.0045, 0.42, x + 0.03, 0.013, 0.05, 'z', 8);
      });
      T.cyl('wsBlue', 0.0065, 0.36, -0.06, 0.013, 0.262, 'x', 8).cyl('wsRed', 0.0065, 0.36, 0.06, 0.013, 0.282, 'x', 8); link(T, 0.262, 0.282); blind(T);
      trays.push({ geos: T.geos(), ys: seq(8, i => 6 + i).concat(seq(10, i => 23 + i)).map(n => Y(n) + u / 2) });

      const N = new K.Batch(); pan(N);                                    // NVLink 交換托盤 ×9
      N.box('wsGold', tw, 0.041, 0.005, 0, 0, zf).plane('rkNvl', tw, 0.041, 0, 0, zf - 0.0032, Math.PI); ears(N);
      seq(2, i => N.box('wsSteel', 0.025, 0.018, 0.012, tw / 2 - (445 + i * 58) / W0 * tw, 0.0042, zf - 0.008).box('wsBlack', 0.019, 0.009, 0.002, tw / 2 - (445 + i * 58) / W0 * tw, 0.0042, zf - 0.0145));
      N.box('wsPcb', tw - 0.06, 0.002, 0.44, 0, -0.015, 0); [-0.13, 0.13].forEach(x => [-0.1, 0.09].forEach(z => N.box('wsCopper', 0.085, 0.006, 0.085, x, -0.009, z).box('wsSteel', 0.078, 0.009, 0.078, x, -0.0015, z)));
      N.cyl('wsBlue', 0.0065, 0.36, -0.04, 0.012, 0.21, 'x', 8).cyl('wsRed', 0.0065, 0.36, 0.04, 0.012, 0.235, 'x', 8); link(N, 0.21, 0.235); blind(N);
      trays.push({ geos: N.geos(), ys: seq(9, i => Y(14 + i) + u / 2) });

      // 背面：盲插歧管、中央母排、NVLink 銅纜匣
      const zm = zb + 0.075, yb = Y(5) + 0.01, yt = M.portY - h / 2 + 0.045, zp = d / 2;
      const strip = new THREE.PlaneGeometry(1, 1), q = strip.attributes.uv; for (let i = 0; i < 4; i++) q.setXY(i, q.getX(i) * 0.25, q.getY(i) * 4);
      [[-1, 'wsBlue'], [1, 'wsRed']].forEach(([a, mk]) => {
        const x = a * M.xOffset, y1 = yt - 0.14, y2 = yb + 0.04, ym = (y1 + y2) / 2;
        B.box('wsSteel', 0.05, yt - yb, 0.05, x, (yt + yb) / 2, zm); [yb - 0.006, yt + 0.006].forEach(y => B.box('wsZinc', 0.056, 0.012, 0.056, x, y, zm));
        B.box(mk, 0.032, y1 - y2, 0.003, x, ym, zm + 0.0262).put('wsFlow', strip, K.tf(x, ym, zm + 0.0285, 0, 0, a < 0 ? Math.PI : 0, 0.032, y1 - y2, 1));    // 供水向下、回水向上
        B.cyl('wsSteel', rb * 1.05, zp - zm, x, yt - 0.045, (zp + zm) / 2, 'z', 18).cyl('wsSteel', rb * 1.5, 0.014, x, yt - 0.045, zp - 0.006, 'z', 20);             // DN50 軟管接口
        B.cyl('wsBrass', 0.011, 0.05, x, yb - 0.03, zm, 'y', 8).box('wsRed', 0.03, 0.005, 0.008, x + 0.014, yb - 0.035, zm).cyl('wsBrass', 0.009, 0.045, x, yt + 0.03, zm, 'y', 10);
        [0.2, 0.5, 0.8].forEach(k => B.box('wsZinc', 0.05, 0.02, 0.006, x + a * 0.04, yb + (yt - yb) * k, zm - 0.01));
      });
      B.box('wsBlack', 0.05, 38 * u, 0.012, 0, Y(20), zb + 0.03); [-0.011, 0.011].forEach(x => B.box('wsCopper', 0.012, 38 * u, 0.03, x, Y(20), zb + 0.05));
      [-0.135, -0.075, 0.075, 0.135].forEach(x => { B.box('wsDark', 0.052, 27 * u, 0.075, x, Y(6) + 13.5 * u, zb + 0.055); seq(27, i => B.box(i >= 8 && i < 17 ? 'wsGold' : 'wsBlack', 0.044, u * 0.62, 0.004, x, Y(6 + i) + u / 2, zb + 0.094)); });
      // 集水盤 + 漏液繩
      B.box('wsSteel', w - 0.08, 0.004, 0.26, 0, -h / 2 + 0.072, d / 2 - 0.17).cyl('leakSensor', 0.004, w - 0.14, 0, -h / 2 + 0.079, d / 2 - 0.1, 'x', 6).box('leakSensor', 0.05, 0.03, 0.03, 0.2, -h / 2 + 0.095, d / 2 - 0.06);
    } else if (type === 'network') {
      const T = new K.Batch();                                            // 2U 氣冷交換器 ×8
      T.box('wsDark', tw - 0.01, 2 * u - 0.004, 0.72, 0, 0, zf + 0.36).plane('rkSpec', tw, 2 * u - 0.003, 0, 0, zf - 0.003, Math.PI).plane('rkFan', tw - 0.02, 2 * u - 0.006, 0, 0, zf + 0.7225);
      [0.0195, -0.0175].forEach(y => { [-1, 1].forEach(a => T.box('wsZinc', 0.452, 0.0014, 0.006, tw / 2 - 0.0255 - 0.226, y + a * 0.008, zf - 0.005)); seq(17, i => T.box('wsZinc', 0.0012, 0.016, 0.006, tw / 2 - 0.0255 - i * 0.02825, y, zf - 0.005)); });
      [-1, 1].forEach(a => T.box('wsDark', 0.012, 0.07, 0.022, a * (tw / 2 - 0.007), 0, zf - 0.012));
      [0.0195, -0.0175].forEach(y => seq(16, i => {
        const x = tw / 2 - 0.036 - i * 0.0279, a = i < 8 ? 1 : -1, yel = i % 5 === 4; T.box(yel ? 'wsYellow' : 'wsPaint', 0.0095, 0.01, 0.022, x, y, zf - 0.012);
        T.geo(yel ? 'wsYellow' : 'wsAqua', K.sweep(null, 0.0019, { curve: { c: new THREE.CubicBezierCurve3(K.V(x, y, zf - 0.02), K.V(x, y - 0.004, zf - 0.055), K.V(a * 0.22, y - 0.02 - (i % 8) * 0.0015, zf - 0.065), K.V(a * 0.274, y - 0.03, -d / 2 - 0.002 + (i % 8) * 0.004)), n: 9 }, seg: 4 }));
      }));
      const ns = seq(8, i => i * 5); trays.push({ geos: T.geos(), ys: ns.map(n => Y(n + 3) + u) });
      ns.forEach(n => { body('wsDark', n, 1, 0.3); face('rkPatch', n, 1); B.box('wsBlack', tw - 0.01, u - 0.004, 0.1, 0, Y(n + 1) + u / 2, zf + 0.05); seq(5, i => B.tor('wsDark', 0.019, 0.0022, -0.21 + i * 0.105, Y(n + 1) + u / 2, zf - 0.022, 'x', Math.PI * 2, 12)); face('rkBlank', n + 2, 1); });
      face('rkMgmt', 40, 1); body('wsDark', 40, 1, 0.4); face('rkBlank', 41, 1);
      [-1, 1].forEach(a => { B.cyl('wsAqua', 0.013, 40 * u, a * 0.275, Y(20), -d / 2 + 0.018, 'y', 10).cyl('wsYellow', 0.006, 40 * u, a * 0.262, Y(20), -d / 2 + 0.008, 'y', 8); seq(12, i => B.tor('wsBlack', 0.0155, 0.003, a * 0.275, Y(1.5 + i * 3.4), -d / 2 + 0.018, 'y', Math.PI * 2, 12)); });
      B.box('wsBlack', 0.05, 40 * u, 0.012, 0, Y(20), d / 2 - 0.14); [-0.01, 0.01].forEach(x => B.box('wsCopper', 0.01, 40 * u, 0.024, x, Y(20), d / 2 - 0.125));
      ns.forEach(n => [-1, 1].forEach(a => B.cyl('wsBlack', 0.007, 0.15, a * 0.085, Y(n + 4), d / 2 - 0.125, 'x', 8)));
    } else {
      // 800 VDC 直流備援櫃：BBU ×8、超級電容 ×3、A/B 進線開關
      const T = new K.Batch(); T.box('wsDark', tw - 0.01, 3 * u - 0.004, td, 0, 0, zf + td / 2).plane('rkBbu', tw, 3 * u - 0.003, 0, 0, zf - 0.003, Math.PI); grips(T, 6, 0.0832, -0.02, 3, 'wsBlue');
      trays.push({ geos: T.geos(), ys: seq(8, i => Y(i * 3) + 1.5 * u) });
      const E = new K.Batch(); E.box('wsDark', tw - 0.01, 3 * u - 0.004, td, 0, 0, zf + td / 2).plane('rkCap', tw, 3 * u - 0.003, 0, 0, zf - 0.003, Math.PI); grips(E, 4, 0.1248, -0.02, 3, 'wsGreen');
      trays.push({ geos: E.geos(), ys: [24, 27, 30].map(n => Y(n) + 1.5 * u) });
      face('rkBlank', 33, 1); body('wsDark', 34, 3); face('rkBrk', 34, 3); [37, 38, 39, 40, 41].forEach(n => face('rkBlank', n, 1));
      B.box('wsShell', w - 0.08, 41 * u, 0.012, 0, Y(20.5), d / 2 - 0.05); seq(30, i => B.box('wsDark', w - 0.2, 0.008, 0.004, 0, Y(2) + i * 0.055, d / 2 - 0.043)); B.box('wsYellow', 0.13, 0.1, 0.004, 0, Y(38.5), d / 2 - 0.042).box('wsBlack', 0.02, 0.12, 0.02, w / 2 - 0.09, 0, d / 2 - 0.035);
    }
    Object.entries(mods).forEach(([mk, o]) => {
      const T = new K.Batch(), dp = deps[o.ns[0]]; T.plane(mk, tw, o.k * u - 0.003, 0, 0, zf - 0.004, Math.PI); if (dp) T.box(dp[0], tw - 0.01, o.k * u - 0.004, dp[1], 0, 0, zf + dp[1] / 2); else T.box('wsDark', tw, o.k * u - 0.004, 0.004, 0, 0, zf);
      if (mk === 'rkPsu') grips(T, 6, 0.0832, -0.024); if (mk === 'rkBrk') { seq(4, i => T.box('wsBlack', 0.052, 0.086, 0.012, tw / 2 - 0.24 - i * 0.0744, 0.001, zf - 0.009).box(i < 2 ? 'wsBlue' : 'wsRed', 0.02, 0.016, 0.004, tw / 2 - 0.24 - i * 0.0744, 0.03, zf - 0.016).box('wsDark', 0.018, 0.034, 0.02, tw / 2 - 0.24 - i * 0.0744, -0.002, zf - 0.022, 0.35)); [-1, 1].forEach(a => T.box('wsZinc', 0.175, 0.003, 0.005, tw / 2 - 0.1008, a * 0.0565 - 0.0, zf - 0.006)); }
      trays.push({ geos: T.geos(), ys: o.ns.map(n => Y(n) + o.k * u / 2) });
    });
    return { geos: B.geos(), trays, Y, u, top, tw, zf };
  },

  createRackV2(x, y, z, rot, name, type, idx) {
    const K = WSKit, R = this.VR_LAYOUT.rack, w = R.w, h = R.h, d = R.d, P = (this._protos = this._protos || {}), q = P[type] || (P[type] = this._rackProto(type)), e = this.ws[type];
    const G = new THREE.Group(); G.position.set(x, h / 2, z); G.rotation.y = rot; G.userData = { type: 'Rack', name }; this.scene.add(G);
    const body = new THREE.Group(); G.add(body); (this.rackBodies = this.rackBodies || []).push(body);
    Object.entries(q.geos).forEach(([k, g]) => { const m = new THREE.Mesh(g, this.materials[k]); m.castShadow = k === 'wsUber'; m.receiveShadow = true; body.add(m); });
    q.trays.forEach(t => Object.entries(t.geos).forEach(([k, g]) => {
      const m = new THREE.InstancedMesh(g, this.materials[k], t.ys.length), ms = t.ys.map(v => K.tf(0, v, 0)); ms.forEach((a, i) => m.setMatrixAt(i, a)); m.receiveShadow = true; m.frustumCulled = false;
      m.userData = { originalMatrices: ms, isTrayComponent: true }; body.add(m); this.explodeInstancedMeshes.push(m);
    }));
    // 頂板往上、列端側板往外拆
    const shell = (pos, dir, fn) => { const g = new THREE.Group(); g.position.set(...pos); g.userData = { isShell: true, origPos: g.position.clone(), explodeDir: new THREE.Vector3(...dir) }; const b = new K.Batch(); fn(b); b.build(g); body.add(g); if (dir.some(v => v)) this.explodeShells.push(g); return g; };
    const lid = shell([0, h / 2 - 0.008, 0], [0, this.EXPLODE.tray, 0], b => {
      b.box('wsFrame', w - 0.002, 0.016, d, 0, 0, 0).box('wsDark', 0.24, 0.014, 0.1, 0, 0.015, -0.42).box('wsBlack', 0.2, 0.004, 0.05, 0, 0.023, -0.42); for (let i = 0; i < 33; i++) b.box('wsRubber', 0.003, 0.004, 0.046, -0.096 + i * 0.006, 0.026, -0.42, 0, 0, (i % 3 - 1) * 0.25);      // 毛刷
      [-1, 1].forEach(a => { b.box('wsFrame', 0.018, 0.006, d - 0.08, a * (w / 2 - 0.03), 0.0105, 0).cyl('wsZinc', 0.006, 0.004, a * 0.105, 0.024, -0.38, 'y', 10).cyl('wsZinc', 0.006, 0.004, a * 0.105, 0.024, -0.46, 'y', 10); [-1, 1].forEach(q => b.lathe('wsZinc', [[0, 0], [0.014, 0], [0.014, 0.005], [0.008, 0.009], [0, 0.009]], a * (w / 2 - 0.03), 0.0135, q * (d / 2 - 0.09), 'y', 18).tor('wsZinc', 0.0125, 0.0035, a * (w / 2 - 0.03), 0.034, q * (d / 2 - 0.09), 'x', Math.PI * 2, 20)); });
      b.box('wsDark', 0.36, 0.005, 0.2, 0, 0.0105, 0.42); for (let i = 0; i < 10; i++) b.box('wsBlack', 0.3, 0.001, 0.007, 0, 0.0135, 0.345 + i * 0.0165);      // 後段盲蓋 + 通風縫
    });      // 含纜線毛刷入口
    [-1, 1].forEach(a => {
      const end = (idx === 0 && (rot ? a > 0 : a < 0)) || (idx === R.xs.length - 1 && (rot ? a < 0 : a > 0));
      shell([a * (w / 2 - 0.003), 0.01, 0], [end ? a * 0.2 : 0, 0, 0], b => { b.box('wsFrame', 0.006, h - 0.1, d - 0.06, 0, 0, 0); if (end) [-1, 1].forEach(c => {      // 列端側板：上下兩片可拆板 + 壓摺框 + 通風孔 + 四分之一轉鎖扣
        b.box('wsDark', 0.012, 0.92, d * 0.82, a * 0.008, c * 0.5, 0); [-1, 1].forEach(q => b.box('wsFrame', 0.004, 0.86, 0.012, a * 0.0155, c * 0.5, q * d * 0.38).box('wsFrame', 0.004, 0.012, d * 0.77, a * 0.0155, c * 0.5 + q * 0.425, 0));
        for (let i = 0; i < 12; i++) [-0.24, 0, 0.24].forEach(z => b.box('wsBlack', 0.001, 0.007, 0.2, a * 0.0145, c * 0.5 + 0.19 + i * 0.016, z));
        [-0.36, 0.36].forEach(z => b.cyl('wsZinc', 0.011, 0.006, a * 0.0165, c * 0.5 + 0.375, z, 'x', 18).box('wsBlack', 0.002, 0.003, 0.014, a * 0.02, c * 0.5 + 0.375, z)); b.box('wsBlack', 0.004, 0.035, 0.13, a * 0.0155, c * 0.5 - 0.3, 0).box('wsZinc', 0.01, 0.012, 0.11, a * 0.021, c * 0.5 - 0.29, 0);
      }); });
    });
    const W = this.WHIP, BW = this.VR_LAYOUT.busway, rr = W.rad[type];
    [[BW.outerZ, 'wsBlue'], [BW.innerZ, 'wsRed']].forEach(([bz, mk]) => {
      const lz = Math.abs(R.rowA_z) - bz, B = new K.Batch();
      B.box('wsDark', type === 'sidecar' ? 0.2 : 0.11, 0.006, 0.09, 0, 0.011, lz).box(mk, 0.05, 0.002, 0.016, 0, 0.0145, lz - 0.032);
      W.feeds(type).forEach(dx => B.cyl('wsZinc', rr * 1.75, 0.02, dx, 0.024, lz, 'y', 6).cyl('wsBlack', rr * 1.45, 0.034, dx, 0.051, lz, 'y', 16, rr * 1.1));
      B.build(lid);
    });
    // 頂部 5U 識別面板
    const lab = { compute: ['NVIDIA VR200 NVL72', `${e.kW} kW ‧ 800 VDC ‧ 液冷`, '#76b900'], network: ['NETWORK SWITCH', `${e.kW} kW ‧ 800 VDC ‧ 氣冷`, '#38bdf8'], sidecar: ['800 VDC SIDECAR', 'BBU + 超級電容', '#f59e0b'] }[type];
    const id = name.replace('Rack-', ''), fh = h / 2 - 0.05 - q.Y(q.top);
    const m = K.texMat('rkId_' + id, 768, Math.round(768 * fh / q.tw), (g, W, H) => {
      g.fillStyle = '#14171c'; g.fillRect(0, 0, W, H); g.fillStyle = lab[2]; g.fillRect(0, H - 10, W, 10); g.textBaseline = 'middle';
      g.textAlign = 'left'; g.fillStyle = '#f3f4f6'; g.font = `800 54px ${K.FONT}`; g.fillText(lab[0], 34, H * 0.36, 560); g.fillStyle = '#aab3bf'; g.font = `600 38px ${K.FONT}`; g.fillText(lab[1], 34, H * 0.68, 560);
      g.textAlign = 'right'; g.fillStyle = lab[2]; g.font = `800 104px ${K.FONT}`; g.fillText(id, W - 30, H * 0.5);
    }, { metalness: 0.1, roughness: 0.6 });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(q.tw, fh), m); pl.position.set(0, q.Y(q.top) + fh / 2 - lid.position.y, q.zf - 0.004); pl.rotation.y = Math.PI; lid.add(pl);      // 識別面板跟頂板一起拆
    const hit = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false })); hit.userData = G.userData; G.add(hit); this.interactables.push(hit);
    return G;
  },

  buildDataCenterV2() {
    const K = WSKit, C = this.VR_LAYOUT.cdu, R = this.VR_LAYOUT.rack; K.mat('wsAqua', 0x18a5b5, 0.05, 0.5);
    this.createCDUV2(C.x, C.zA, 1, 'CDU-A', 'Row B'); this.createCDUV2(C.x, C.zB, -1, 'CDU-B', 'Row A');
    this._rackFaces();
    const typeOf = i => (R.gpuIndices.includes(i) ? 'compute' : (i === 2 || i === 9) ? 'sidecar' : 'network');
    const label = { compute: 'VR200 COMPUTE', network: 'NETWORK SWITCH', sidecar: '800 VDC SIDECAR' }, legacy = { compute: 'compute', network: 'switch', sidecar: 'power' };
    [['A', R.rowA_z, 0], ['B', R.rowB_z, Math.PI]].forEach(([r, z, rot]) => R.xs.forEach((x, i) => {
      const t = typeOf(i), g = this.createRackV2(x, 0, z, rot, `Rack-${r}${i + 1}`, t, i);
      Object.assign(g.userData, { rackType: legacy[t], kind: t, typeLabel: label[t], ratedPower: t === 'sidecar' ? this.ws.sidecar.loss : this.ws[t].kW });
    }));
  },
});
