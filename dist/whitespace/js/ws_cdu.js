// 列間 CDU（In-Row, 液對液）：P&ID 對應的實體配管
//   一次側 FWS：頂入 → Y 過濾器 → 板熱(下) → 板熱(上) → 電動二通閥 → 頂出
//   二次側 TCS：頂入(回水) → 吸入集管 → 泵 A/B (1 用 1 備, 變頻) → 板熱(上) → 板熱(下) → 50 µm 過濾 → 流量計 → 頂出(供水)
Object.assign(DTC, {
  createCDUV2(cx, cz, face, name, serves) {
    const K = WSKit, L = this.VR_LAYOUT.cdu, P = L.ports, w = L.w, h = L.h, d = L.d, r = 0.05, s = face;
    const G = new THREE.Group(); G.position.set(cx, 0, cz); G.userData = { type: 'CDU', name, serves }; this.scene.add(G);
    const p = (x, y, z) => [x, y, s * z], rotF = s > 0 ? 0 : Math.PI;
    const B = new K.Batch();
    const pipe = (mk, pts, rr = r) => B.pipe(mk, pts.map(q => p(...q)), rr, { bend: rr * 2.4, flow: true });
    const fit = (type, pos, dir, rr = r, f = [0, 0, 1], ...a) => K.put(B, type, p(...pos), [dir[0], dir[1], s * dir[2]], rr, [f[0], f[1], s * f[2]], ...a);
    const Y = [0, 1, 0], Z = [0, 0, 1], X = [1, 0, 0];

    // ── 底座 / 骨架 / 集水盤 ──
    B.box('wsFrame', w, 0.1, d, 0, 0.05, 0).box('wsSteel', w - 0.1, 0.012, d - 0.1, 0, 0.106, 0);
    [[-1, 0], [1, 0]].forEach(([a]) => B.box('wsSteel', 0.01, 0.04, d - 0.1, a * (w / 2 - 0.055), 0.125, 0)); [-1, 1].forEach(a => B.box('wsSteel', w - 0.1, 0.04, 0.01, 0, 0.125, a * (d / 2 - 0.055)));
    [-1, 1].forEach(a => [-1, 1].forEach(b => B.box('wsFrame', 0.045, h - 0.1, 0.045, a * (w / 2 - 0.0225), h / 2 + 0.05, b * (d / 2 - 0.0225)).cyl('wsBlack', 0.03, 0.03, a * (w / 2 - 0.1), 0.0, b * (d / 2 - 0.1))));
    [0.12, h - 0.045].forEach(y => { [-1, 1].forEach(a => { B.box('wsFrame', w, 0.04, 0.04, 0, y, a * (d / 2 - 0.02)); B.box('wsFrame', 0.04, 0.04, d, a * (w / 2 - 0.02), y, 0); }); });
    B.box('wsFrame', 0.03, 0.03, d - 0.1, -0.02, 1.29, 0).box('wsFrame', w - 0.1, 0.03, 0.03, 0, 1.29, s * -0.44);

    // ── 板式熱交換器（墊片式，前框板四接口）──
    const hx = -0.275, hy0 = 0.16, hh = 1.1, hw = 0.46;
    B.box('wsPaint', hw, hh, 0.035, hx, hy0 + hh / 2, s * 0.085).box('wsPaint', hw, hh, 0.035, hx, hy0 + hh / 2, s * -0.4);
    const np = 46; for (let i = 0; i < np; i++) B.box(i % 3 ? 'wsSteel' : 'wsBlack', hw - 0.05, hh - 0.07, 0.0062, hx, hy0 + hh / 2, s * (0.06 - (i + 0.5) * 0.44 / np));
    [hy0 + hh - 0.012, hy0 + 0.02].forEach(y => B.box('wsZinc', 0.035, 0.03, 0.62, hx, y, s * -0.16));
    [-1, 1].forEach(a => [0.12, 0.38, 0.62, 0.86].forEach(k => { B.cyl('wsZinc', 0.009, 0.6, hx + a * (hw / 2 - 0.014), hy0 + hh * k, s * -0.155, 'z', 8); [0.112, -0.428].forEach(z => B.cyl('wsZinc', 0.017, 0.016, hx + a * (hw / 2 - 0.014), hy0 + hh * k, s * z, 'z', 6)); }));
    const xF = P.fws.x, xT = -0.12, yt = 1.12, yb = 0.29;
    [[xF, yt], [xF, yb], [xT, yt], [xT, yb]].forEach(([x, y]) => fit('flange', [x, y, 0.112], Z, r));

    // ── 一次側 ──
    pipe('wsFwsS', [[xF, h + 0.02, P.fws.zS], [xF, yb, P.fws.zS], [xF, yb, 0.12]]);
    pipe('wsFwsR', [[xF, yt, 0.12], [xF, yt, 0.235], [xF, 1.72, 0.235], [xF, 1.72, P.fws.zR], [xF, h + 0.02, P.fws.zR]]);
    fit('strainer', [xF, 0.72, P.fws.zS], [0, -1, 0], r, [-1, 0, 0.15]);
    fit('control', [xF, 1.44, 0.235], Y, r, [1, 0, 0]);
    fit('sensor', [xF, 1.15, P.fws.zS], Y, r, [-1, 0, 0]); fit('gauge', [xF, 1.3, P.fws.zS], Y, r); fit('gauge', [xF, 0.5, P.fws.zS], Y, r, [1, 0, 0.4]);

    // ── 二次側：吸入集管 → 雙泵 → 排出集管 → 板熱 ──
    const xs = P.tcs.xR, zT = P.tcs.z, xd = 0.515, yp = 0.3, pz = [-0.3, 0.02], px = 0.335;
    pipe('wsRed', [[xs, h + 0.02, zT], [xs, yp, zT]]);
    B.cyl('wsRed', r * 1.1, 0.5, xs, yp, s * -0.14, 'z', 18); [-0.39, 0.11].forEach(z => B.sph('wsRed', r * 1.1, xs, yp, s * z));
    pz.forEach((z, i) => {
      const q = 0.036;
      B.cyl('wsRed', q, 0.14, (xs + px) / 2 - 0.03, yp, s * z, 'x').cyl('wsRed', q, 0.14, (xd + px) / 2 + 0.02, yp, s * z, 'x');
      fit('butterfly', [xs + 0.085, yp, z], X, q, [0, 1, 0], false); fit('butterfly', [xd - 0.06, yp, z], X, q, [0, 1, 0], false);
      // 立式管道泵：蝸殼 + 聯軸段 + 變頻馬達
      B.box('wsDark', 0.2, 0.05, 0.2, px, 0.15, s * z).cyl('wsCast', 0.05, 0.1, px, 0.22, s * z, 'y', 16).sph('wsCast', 0.088, px, yp, s * z, 0.8).cyl('wsCast', 0.07, 0.05, px, yp + 0.09, s * z, 'y', 20);
      [0, 1, 2, 3].forEach(k => { const a = (k + 0.5) * Math.PI / 2; B.cyl('wsCast', 0.011, 0.12, px + Math.cos(a) * 0.055, yp + 0.17, s * z + Math.sin(a) * 0.055, 'y', 6); });
      B.cyl('wsSteel', 0.016, 0.12, px, yp + 0.17, s * z, 'y', 10).cyl('wsCast', 0.1, 0.025, px, yp + 0.235, s * z, 'y', 24).cyl('wsPaint', 0.088, 0.3, px, yp + 0.4, s * z, 'y', 24);
      for (let k = 0; k < 22; k++) { const a = k / 22 * Math.PI * 2; B.box('wsPaint', 0.02, 0.27, 0.004, px + Math.cos(a) * 0.095, yp + 0.4, s * z + Math.sin(a) * 0.095, 0, -a); }
      B.cyl('wsDark', 0.1, 0.07, px, yp + 0.59, s * z, 'y', 24, 0.07).box('wsDark', 0.075, 0.1, 0.06, px, yp + 0.42, s * (z + 0.12));
      K.plate(G, 'pump' + i, [`P-${i + 1}`, i ? '備用' : '運轉'], 0.07, p(px, yp + 0.425, z + 0.152), rotF, { px: 256, accent: i ? '#f59e0b' : '#22c55e' });
      fit('sensor', [px, yp + 0.02, z], Y, 0.07, [-0.5, 0, 0.8]);
    });
    B.cyl('wsRed', r * 1.1, 0.44, xd, yp, s * -0.14, 'z', 18); B.sph('wsRed', r * 1.1, xd, yp, s * -0.36);
    pipe('wsRed', [[xd, yp, 0.02], [xd, yp, 0.415], [xd, yt, 0.415], [xT, yt, 0.415], [xT, yt, 0.12]]);
    fit('gauge', [0.2, yt, 0.415], X, r); fit('sensor', [0.34, yt, 0.415], X, r, [0, 1, 0]);
    // 供水：板熱下出 → 過濾器 → 頂出
    const xu = 0.035, zu = 0.275, xo = P.tcs.xS;
    pipe('wsBlue', [[xT, yb, 0.12], [xT, yb, zu], [xu, yb, zu], [xu, 1.6, zu], [xo, 1.6, zu], [xo, 1.6, zT], [xo, h + 0.02, zT]]);
    B.cyl('wsSteel', 0.082, 0.34, xu, 0.76, s * zu, 'y', 26).sph('wsSteel', 0.082, xu, 0.59, s * zu, 0.5).cyl('wsSteel', 0.096, 0.03, xu, 0.935, s * zu, 'y', 26); for (let k = 0; k < 8; k++) B.cyl('wsZinc', 0.008, 0.05, xu + Math.cos(k * Math.PI / 4) * 0.084, 0.935, s * zu + Math.sin(k * Math.PI / 4) * 0.084, 'y', 6);
    fit('gauge', [xu, 1.08 - 0.06, zu], Y, r); fit('gauge', [xu, 0.48, zu], Y, r);
    fit('flowmeter', [xo, 1.9, zT], Y, r, [0.35, 0, 1]); fit('sensor', [0.2, 1.6, zu], X, r, [0, 1, 0]); fit('aav', [0.33, 1.6, zu], X, r, [0, 1, 0]);
    // 定壓膨脹槽 + 安全閥，接泵吸入側
    B.cyl('wsWhite', 0.115, 0.26, 0.36, 1.2, s * -0.3, 'y', 26).sph('wsWhite', 0.115, 0.36, 1.33, s * -0.3, 0.55).sph('wsWhite', 0.115, 0.36, 1.07, s * -0.3, 0.55).cyl('wsBrass', 0.012, 0.05, 0.36, 1.41, s * -0.3);
    B.pipe('wsSteel', [p(0.36, 1.0, -0.3), p(0.36, 0.975, -0.44), p(xs, 0.975, -0.44), p(xs, yp, -0.44), p(xs, yp, -0.4)], 0.011, { bend: 0.03, seg: 8 });

    // ── 電控箱：變頻器 ×2、PLC、斷路器（800 VDC 進線）──
    const ez = 0.1, ex = -0.14;
    B.box('wsShell', 0.4, 0.72, 0.012, ex, 1.69, s * (ez - 0.2)); [-1, 1].forEach(a => B.box('wsShell', 0.012, 0.72, 0.2, ex + a * 0.2, 1.69, s * (ez - 0.1))); [1.33, 2.05].forEach(y => B.box('wsShell', 0.41, 0.012, 0.2, ex, y, s * (ez - 0.1)));
    [-0.1, 0.1].forEach(a => { B.box('wsDark', 0.14, 0.26, 0.12, ex + a, 1.84, s * (ez - 0.12)).box('wsBlack', 0.06, 0.045, 0.004, ex + a, 1.9, s * (ez - 0.058)).box('wsLed', 0.008, 0.008, 0.003, ex + a + 0.045, 1.9, s * (ez - 0.058)); for (let k = 0; k < 6; k++) B.box('wsBlack', 0.1, 0.004, 0.003, ex + a, 1.74 + k * 0.012, s * (ez - 0.059)); });
    B.box('wsZinc', 0.34, 0.012, 0.01, ex, 1.6, s * (ez - 0.18)); for (let k = 0; k < 7; k++) B.box(k < 2 ? 'wsPaint' : 'wsWhite', 0.036, 0.09, 0.06, ex - 0.14 + k * 0.045, 1.6, s * (ez - 0.15)).box('wsBlack', 0.012, 0.02, 0.008, ex - 0.14 + k * 0.045, 1.605, s * (ez - 0.117));
    B.box('wsWhite', 0.34, 0.05, 0.04, ex, 1.5, s * (ez - 0.17)); for (let k = 0; k < 16; k++) B.box(k % 4 ? 'wsZinc' : 'wsGreen', 0.012, 0.05, 0.045, ex - 0.15 + k * 0.02, 1.42, s * (ez - 0.17));
    B.build(G);

    // ── 可拆外殼 ──
    const shell = (x, y, z, dir, fn) => { const g = new THREE.Group(); g.position.set(x, y, s * z); g.userData = { isShell: true, origPos: g.position.clone(), explodeDir: new THREE.Vector3(dir[0], dir[1], s * dir[2]) }; const b = new K.Batch(); fn(b, g); b.build(g); G.add(g); this.explodeShells.push(g); return g; };
    // 頂板（開四個法蘭套管）
    shell(0, h, 0, [0, 0.4, 0], b => { b.box('wsShell', w, 0.025, d, 0, -0.012, 0); [[xF, P.fws.zS], [xF, P.fws.zR], [P.tcs.xR, zT], [P.tcs.xS, zT]].forEach(q => b.cyl('wsBlack', 0.086, 0.012, q[0], 0.004, s * q[1], 'y', 24)); });
    // 背板／外側板：透明檢視窗；內側板：百葉鈑金
    shell(0, 1.15, -d / 2 + 0.006, [0, 0, -0.5], b => b.box('wsClear', w - 0.09, 2.0, 0.006, 0, 0, 0));
    shell(-w / 2 + 0.006, 1.15, 0, [-0.4, 0, 0], b => b.box('wsClear', 0.006, 2.0, d - 0.09, 0, 0, 0));
    shell(w / 2 - 0.006, 1.15, 0, [0.3, 0, 0], b => { b.box('wsShell', 0.012, 2.0, d - 0.09, 0, 0, 0); for (let i = 0; i < 14; i++) b.box('wsDark', 0.006, 0.01, d * 0.6, 0.006, -0.8 + i * 0.03, 0).box('wsDark', 0.006, 0.01, d * 0.6, 0.006, 0.45 + i * 0.03, 0); });
    // 前門：左右對開透明門 + 上方控制面板
    [-1, 1].forEach(a => shell(a * w / 4, 0.94, d / 2 + 0.004, [a * 0.25, 0, 0.55], b => {
      const dw = w / 2 - 0.006, dh = 1.6; [-1, 1].forEach(q => b.box('wsShell', 0.045, dh, 0.022, q * (dw / 2 - 0.0225), 0, 0).box('wsShell', dw, 0.045, 0.022, 0, q * (dh / 2 - 0.0225), 0));
      b.box('wsClear', dw - 0.09, dh - 0.09, 0.005, 0, 0, 0).box('wsBlack', 0.02, 0.16, 0.022, -a * (dw / 2 - 0.022), 0, s * 0.02);
    }));
    const bez = {}; const panel = shell(0, 1.965, d / 2 + 0.004, [0, 0.1, 0.5], b => {
      b.box('wsShell', w - 0.006, 0.43, 0.022, 0, 0, 0).box('wsBlack', 0.36, 0.2, 0.012, s * -0.3, 0.02, s * 0.015).cyl('wsYellow', 0.032, 0.012, s * 0.47, -0.1, s * 0.016, 'z', 20).cyl('wsRed', 0.021, 0.035, s * 0.47, -0.1, s * 0.03, 'z', 20);
    });
    if (!this.materials.cduScreenM) this.materials.cduScreenM = new THREE.MeshBasicMaterial({ map: this.textures.cduScreen, toneMapped: false });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.17), this.materials.cduScreenM); scr.position.set(s * -0.3, 0.02, s * 0.0225); scr.rotation.y = rotF; panel.add(scr);
    K.plate(panel, 'cdu' + name, [name, `額定 ${(WSEngine.D.cdu.ratedKW / 1000).toFixed(1)} MW ‧ 供 ${serves}`], 0.42, [s * 0.18, 0.07, s * 0.0125], rotF, { accent: '#0ea5e9' });
    ['green', 'yellow', 'red'].forEach((k, i) => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.013, 14, 10), new THREE.MeshBasicMaterial({ color: 0x22c55e })); l.position.set(s * (0.06 + i * 0.07), -0.1, s * 0.014); panel.add(l); bez[k] = l; });
    G.userData.indicators = bez; this.cduIndicators.push(bez);

    const hit = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = h / 2; hit.userData = G.userData; G.add(hit); this.interactables.push(hit);
    return G;
  },

  updateCduScreen() {
    const c = this.textures.cduScreen.image, g = c.getContext('2d'), S = this.ws || (this.ws = WSEngine.solve()), u = S.cdu, o = this.supplyTempOffset || 0, bad = this.leakAlarm;
    g.fillStyle = '#06121f'; g.fillRect(0, 0, 512, 256); g.fillStyle = bad ? '#ef4444' : '#0ea5e9'; g.fillRect(0, 0, 512, 34);
    g.fillStyle = '#fff'; g.font = 'bold 20px monospace'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(bad ? 'LEAK DETECTED - CHECK DRIP TRAY' : 'CDU  L/L  AUTO', 12, 24);
    const row = (y, a, b, col) => { g.fillStyle = '#94a3b8'; g.font = '18px monospace'; g.fillText(a, 14, y); g.fillStyle = col; g.font = 'bold 24px monospace'; g.fillText(b, 190, y); };
    row(70, 'TCS SUP', `${(S.tS + o).toFixed(1)} C  ${u.pSup.toFixed(2)} bar`, '#60a5fa'); row(104, 'TCS RET', `${(S.tR + o).toFixed(1)} C  ${u.pRet.toFixed(2)} bar`, '#f87171');
    row(138, 'FLOW', `${u.flow.toFixed(0)} m3/h`, '#e2e8f0'); row(172, 'DUTY', `${u.kW.toFixed(0)} kW  ${u.pct.toFixed(0)}%`, '#e2e8f0'); row(206, 'PUMP 1/2', `${u.rpm.toFixed(0)} rpm / STBY`, '#4ade80'); row(240, 'FWS', `${u.fS.toFixed(0)} / ${u.fR.toFixed(0)} C`, '#2dd4bf');
    this.textures.cduScreen.needsUpdate = true;
  },
});
