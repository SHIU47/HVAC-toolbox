// ═══════════════════════════════════════════════════════════════════
// 161 kV 特高壓變電站 (戶外 AIS)：輸電鐵塔 → 門型鋼構 → 避雷器/CVT → 隔離開關
//   → SF6 斷路器 → MOF → 主變壓器 161/22.8 kV → 22.8 kV 電纜溝進機房
// 採「線路—變壓器」單元接線，A/B 兩回線各自獨立；電力由西 (−x) 往東
// ═══════════════════════════════════════════════════════════════════
const Substation = (() => {
  const K = MepParts, m = K.m, { M, V, led, std, box, rbox, cyl, plate, sprite, canvasTex, flowMat, scaleV, run } = MepKit, D = POWER.D;
  const UP = V(0, 1, 0), HVC = '#ef4444';
  const X = { tower: -62, gantry: -49, la: -46, ds: -42.6, cb: -38.4, mof: -34.8, mtr: -29, house: -20.6 };
  const ZB = 7.2, P = [-2.2, 0, 2.2], YB = 4.6;              // 間隔中心、相距 2.2 m、母線高度
  const YARD = { x0: -55, x1: -17, z: 14 };
  const steel = () => std('galv', 0x9aa5b1, 0.6, 0.5), conc = () => std('conc', 0x6b7280, 0, 0.95), porc = () => std('porc', 0x7c3f2c, 0.1, 0.35), poly = () => std('poly', 0x7d8794, 0.05, 0.6);

  // 桿件收集後一次畫 (InstancedMesh)，鐵塔與鋼構才不會拖慢畫面
  function frame(parent, mat) {
    const L = [];
    return {
      s: (a, b, r = 0.05) => L.push([a, b, r]),
      done: () => {
        const m = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), mat, L.length), o = new THREE.Object3D();
        L.forEach(([a, b, r], i) => { const d = b.clone().sub(a), l = d.length(); o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(UP, d.normalize()); o.scale.set(r, l, r); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
        m.frustumCulled = false; m.castShadow = true; parent.add(m);
      },
    };
  }
  // 方形格構柱：四主材 + 斜材
  function lattice(f, base, top, wb, wt, n, r = 0.06) {
    const at = (t, i) => { const w = (wb + (wt - wb) * t) / 2, c = base.clone().lerp(top, t), ax = top.clone().sub(base).normalize(), h = Math.abs(ax.y) > 0.5; const [u, v] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i % 4]; return c.add(h ? V(u * w, 0, v * w) : V(u * w, v * w, 0)); };
    for (let k = 0; k < n; k++) for (let i = 0; i < 4; i++) { const a = k / n, b = (k + 1) / n; f.s(at(a, i), at(b, i), r); f.s(at(b, i), at(b, i + 1), r * 0.55); f.s(at(a, i), at(b, i + 1), r * 0.55); f.s(at(a, i + 1), at(b, i), r * 0.55); }
  }
  const lathes = {};
  function insulator(g, a, b, r = 0.13, mat = porc()) {        // a→b 傘裙礙子
    const d = b.clone().sub(a), h = d.length(), key = h.toFixed(2) + r;
    if (!lathes[key]) { const n = Math.max(4, Math.round(h / 0.11)), pts = [new THREE.Vector2(0.001, 0)]; for (let i = 0; i < n; i++) { const y = h * i / n, s = h / n; pts.push(new THREE.Vector2(r * 0.5, y), new THREE.Vector2(r * 0.5, y + s * 0.45), new THREE.Vector2(r, y + s * 0.5), new THREE.Vector2(r * 0.5, y + s * 0.85)); } pts.push(new THREE.Vector2(r * 0.5, h), new THREE.Vector2(0.001, h)); lathes[key] = new THREE.LatheGeometry(pts, 16); }
    const m = new THREE.Mesh(lathes[key], mat); m.position.copy(a); m.quaternion.setFromUnitVectors(UP, d.normalize()); m.castShadow = true; g.add(m); return m;
  }
  // 帶電導線：停電時轉灰 (與其他線路共用流向機制)
  function wire(g, pts, side, r = 0.04) {
    const c = pts.length === 2 ? new THREE.LineCurve3(...pts) : new THREE.CatmullRomCurve3(pts), L = c.getLength(), geo = new THREE.TubeGeometry(c, pts.length === 2 ? 1 : 28, r, 8), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i) * L * 0.5);
    const m = new THREE.Mesh(geo, flowMat('hv' + side, HVC, true)); m.castShadow = true; g.add(m);
  }
  const sag = (a, b, s) => [a, a.clone().lerp(b, 0.25).add(V(0, -s * 0.75, 0)), a.clone().lerp(b, 0.5).add(V(0, -s, 0)), a.clone().lerp(b, 0.75).add(V(0, -s * 0.75, 0)), b];
  // 角鋼支架：基座、地腳螺栓、L 型主材、X 斜撐、頂板
  const stand = (g, x, z, h, w = 0.5) => {
    rbox(g, w + 0.35, 0.2, w + 0.35, conc(), x, 0.1, z, 0.02); rbox(g, w + 0.14, 0.05, w + 0.14, steel(), x, h, z, 0.006);
    [-1, 1].forEach(a => [-1, 1].forEach(b => { const px = x + a * w / 2, pz = z + b * w / 2; box(g, 0.07, h - 0.2, 0.01, steel(), px - a * 0.03, (h + 0.2) / 2, pz); box(g, 0.01, h - 0.2, 0.07, steel(), px, (h + 0.2) / 2, pz - b * 0.03); rbox(g, 0.15, 0.02, 0.15, steel(), px, 0.21, pz, 0.004); K.bolt(g, px + a * 0.05, 0.23, pz + b * 0.05, null, 0.014); K.bolt(g, px + a * 0.05, h + 0.03, pz + b * 0.05, null, 0.012); }));
    const L = Math.hypot(w, h * 0.42), t = Math.atan2(w, h * 0.42); [0.3, 0.72].forEach(k => [-1, 1].forEach(q => { [-1, 1].forEach(b => { box(g, 0.035, L, 0.008, steel(), x, h * k + 0.06, z + b * w / 2 + b * 0.008, false).rotation.z = q * t; box(g, 0.008, L, 0.035, steel(), x + b * w / 2 + b * 0.008, h * k + 0.06, z, false).rotation.x = q * t; }); }));
    K.tube(g, [[x + w / 2 + 0.02, h, z], [x + w / 2 + 0.02, h / 2, z], [x + w / 2 + 0.03, 0.24, z], [x + w / 2 + 0.17, 0.22, z], [x + w / 2 + 0.19, 0.0, z]], 0.009, M.copper(), 10, 6);      // 接地引下線
  };
  const ring = (g, x, y, z, r = 0.26) => { K.torus(g, r, 0.022, M.metal(), x, y, z, 'y', 32); [0, 1, 2].forEach(i => { const t = i * 2.094, e = box(g, r, 0.012, 0.02, M.metal(), x + Math.cos(t) * r / 2, y + 0.02, z + Math.sin(t) * r / 2, false); e.rotation.y = -t; }); };
  // 礙子兩端金屬法蘭、頂部線夾
  const collar = (g, x, y, z, r) => { cyl(g, r, 0.06, steel(), x, y, z, null, 20); K.boltRing(g, x, y + 0.035, z, r * 0.82, 8, 'y', 0.011); };
  const pad = (g, x, y, z) => { cyl(g, 0.035, 0.12, m.alu(), x, y, z, null, 14); rbox(g, 0.16, 0.05, 0.1, m.alu(), x, y + 0.05, z, 0.01); [-0.05, 0.05].forEach(d => K.bolt(g, x + d, y + 0.082, z, null, 0.012)); };
  // 戶外箱：門、鉸鏈、把手、屋簷、電管
  const kiosk = (g, w, h, d, x, y, z, rotY = 0) => { const k = new THREE.Group(); k.position.set(x, y, z); k.rotation.y = rotY; g.add(k); rbox(k, w, h, d, M.shell(), 0, 0, 0, 0.012); rbox(k, w + 0.08, 0.03, d + 0.1, M.shell(), 0, h / 2 + 0.015, 0.02, 0.008); rbox(k, w - 0.05, h - 0.06, 0.02, M.shell(), 0, 0, d / 2 + 0.008, 0.006); K.handle(k, w / 2 - 0.06, 0, d / 2 + 0.018); [-0.36, 0.36].forEach(t => K.hinge(k, -w / 2 + 0.02, h * t, d / 2 + 0.024)); if (h > 0.9) K.louver(k, w * 0.55, 0.12, 0, -h / 2 + 0.16, d / 2 + 0.018); [-0.2, 0, 0.2].forEach(t => cyl(k, 0.024, 0.22, m.steel(), t * w, -h / 2 - 0.1, 0, null, 10)); return k; };

  // ── 避雷器 (含洩漏電流表) + 電容式比壓器 ──
  function arrester() {
    const g = new THREE.Group();
    P.forEach((z, i) => {
      stand(g, -0.75, z, 2.5); [-1, 1].forEach(a => [-1, 1].forEach(b => cyl(g, 0.03, 0.07, m.cream(), -0.75 + a * 0.12, 2.56, z + b * 0.12, null, 10))); collar(g, -0.75, 2.62, z, 0.17); insulator(g, V(-0.75, 2.65, z), V(-0.75, 3.55, z), 0.11, poly()); cyl(g, 0.09, 0.09, m.alu(), -0.75, 3.58, z, null, 18); insulator(g, V(-0.75, 3.62, z), V(-0.75, YB - 0.12, z), 0.11, poly()); ring(g, -0.75, YB - 0.38, z, 0.28); pad(g, -0.75, YB - 0.08, z);
      rbox(g, 0.16, 0.2, 0.1, M.shell(), -0.75, 1.55, z + 0.32, 0.01); K.gauge(g, 0.05, -0.75, 1.58, z + 0.365); K.tube(g, [[-0.75, 2.6, z + 0.15], [-0.75, 2.4, z + 0.34], [-0.75, 1.68, z + 0.33]], 0.01, M.copper());
      stand(g, 0.75, z, 2.1); rbox(g, 0.52, 0.46, 0.52, std('cbTank', 0xaab4c0, 0.5, 0.4), 0.75, 2.38, z, 0.03); rbox(g, 0.58, 0.03, 0.58, steel(), 0.75, 2.6, z, 0.006); K.gauge(g, 0.045, 0.62, 2.42, z + 0.255); rbox(g, 0.2, 0.2, 0.1, M.shell(), 0.86, 2.34, z + 0.3, 0.01); cyl(g, 0.02, 0.8, m.steel(), 0.86, 1.86, z + 0.32, null, 8); collar(g, 0.75, 2.65, z, 0.2); insulator(g, V(0.75, 2.68, z), V(0.75, 3.55, z), 0.16); cyl(g, 0.13, 0.1, steel(), 0.75, 3.6, z, null, 20); insulator(g, V(0.75, 3.65, z), V(0.75, YB - 0.16, z), 0.16); cyl(g, 0.13, 0.1, m.alu(), 0.75, YB - 0.12, z, null, 20); pad(g, 0.75, YB - 0.06, z); K.label(g, 'RST'[i], 0.12, 0.12, 0.6, 2.24, z + 0.2615, ['#dc2626', '#f5b301', '#2563eb'][i], '#fff');
    });
    g.size = { w: 2.6, h: 5, d: 5.6 }; return g;
  }
  // ── 水平中心開啟式隔離開關：setBreaker 會轉動刀臂 ──
  function disconnector() {
    const g = new THREE.Group(), arms = [];
    P.forEach(z => {
      [-1, 1].forEach(a => { stand(g, a, z, 2.5, 0.4); cyl(g, 0.13, 0.12, steel(), a, 2.64, z, null, 20); collar(g, a, 2.72, z, 0.17); insulator(g, V(a, 2.75, z), V(a, YB - 0.16, z), 0.14); cyl(g, 0.11, 0.08, steel(), a, YB - 0.12, z, null, 20); rbox(g, 0.34, 0.03, 0.05, m.steel(), a, 2.6, z + 0.2, 0.005); });
      [-0.08, 0.08].forEach(o => rbox(g, 2.5, 0.14, 0.05, steel(), 0, 2.5, z + o, 0.008)); cyl(g, 0.018, 2.0, m.steel(), 0, 2.6, z + 0.35, 'x', 10);
      [-1, 1].forEach(a => {
        const p = new THREE.Group(); p.userData.live = true; p.position.set(a, YB, z); rbox(p, 0.26, 0.07, 0.24, m.alu(), 0, -0.02, 0, 0.012); cyl(p, 0.07, 0.1, m.alu(), 0, 0.04, 0, null, 18); [-0.08, 0.08].forEach(o => K.bolt(p, a * 0.08, 0.03, o, null, 0.014)); [-0.045, 0.045].forEach(o => rbox(p, 0.9, 0.06, 0.018, m.alu(), -a * 0.45, 0.01, o, 0.004)); [0.25, 0.6].forEach(t => rbox(p, 0.05, 0.05, 0.08, m.alu(), -a * t, 0.01, 0, 0.006));
        if (a > 0) for (let i = 0; i < 4; i++) [-1, 1].forEach(q => rbox(p, 0.16, 0.016, 0.012, M.copper(), -a * 0.92, -0.02 + i * 0.022, q * 0.035, 0.003, false)); else rbox(p, 0.14, 0.08, 0.04, M.copper(), -a * 0.95, 0.01, 0, 0.008, false);
        p.userData.a = a; arms.push(p); g.add(p);
      });
    });
    cyl(g, 0.03, 4.9, steel(), 1.25, 2.6, 0.2, 'z', 12); cyl(g, 0.03, 1.3, steel(), 1.42, 1.95, 2.5, null, 12); rbox(g, 0.1, 0.1, 0.1, m.steel(), 1.38, 2.6, 2.5, 0.01); const k = kiosk(g, 0.42, 0.62, 0.32, 1.42, 1.2, 2.62); K.label(k, '89H 操作機構', 0.24, 0.05, -0.03, 0.18, 0.1795); cyl(k, 0.018, 0.03, m.steel(), -0.06, 0.02, 0.185, 'z', 6);
    g.setBreaker = on => arms.forEach(p => { p.rotation.y = on ? 0 : p.userData.a * 1.45; });
    g.size = { w: 3.2, h: 5, d: 5.8 }; return g;
  }
  // ── 罐式 SF6 斷路器 ──
  function breaker() {
    const g = new THREE.Group(), tank = std('cbTank', 0xaab4c0, 0.5, 0.4), lamps = [];
    P.forEach((z, i) => {
      rbox(g, 1.9, 0.2, 0.9, conc(), 0, 0.1, z, 0.02); [-0.6, 0.6].forEach(x => { [-1, 1].forEach(b => rbox(g, 0.09, 1.16, 0.09, steel(), x, 0.8, z + b * 0.26, 0.008)); rbox(g, 0.12, 0.06, 0.66, steel(), x, 1.34, z, 0.008); rbox(g, 0.2, 0.025, 0.7, steel(), x, 0.215, z, 0.005); [-1, 1].forEach(b => K.bolt(g, x + 0.06, 0.24, z + b * 0.3, null, 0.015)); }); [-1, 1].forEach(b => rbox(g, 1.2, 0.06, 0.05, steel(), 0, 0.9, z + b * 0.26, 0.006));
      cyl(g, 0.34, 1.8, tank, 0, 1.7, z, 'x', 40); [-1, 1].forEach(s => { [0.88, 0.93].forEach(x => cyl(g, 0.4, 0.035, steel(), s * x, 1.7, z, 'x', 40)); K.boltRing(g, s * 0.955, 1.7, z, 0.365, 16, 'x', 0.015); cyl(g, 0.3, 0.06, tank, s * 0.97, 1.7, z, 'x', 36); }); [-0.3, 0.3].forEach(x => K.torus(g, 0.342, 0.012, steel(), x, 1.7, z, 'x', 36)); rbox(g, 0.36, 0.2, 0.012, m.alu(), 0, 1.7, z + 0.344, 0.004); K.label(g, 'SF6 170kV 40kA\n1200 A  60 Hz', 0.32, 0.16, 0, 1.7, z + 0.3515, '#d7dbe0');
      [-1, 1].forEach(a => {
        const b = V(a * 0.5, 2.0, z), t = V(a * 1.3, YB - 0.05, z), u = t.clone().sub(b).normalize(), H = new THREE.Group(); H.position.copy(b); H.quaternion.setFromUnitVectors(UP, u); g.add(H); const len = t.distanceTo(b), q = len * 0.24;
        cyl(H, 0.17, 0.3, tank, 0, 0.02, 0, null, 28); cyl(H, 0.235, 0.26, tank, 0, 0.3, 0, null, 32); [0.16, 0.44].forEach(y => cyl(H, 0.25, 0.03, steel(), 0, y, 0, null, 32)); K.boltRing(H, 0, 0.465, 0, 0.225, 12, 'y', 0.013); cyl(H, 0.15, q - 0.46 + 0.08, steel(), 0, (q + 0.46) / 2, 0, null, 24); rbox(H, 0.12, 0.14, 0.09, M.shell(), 0, 0.3, 0.27, 0.01);      // 套管式比流器 + 端子盒
        insulator(H, V(0, q, 0), V(0, len - 0.08, 0), 0.17); cyl(H, 0.12, 0.09, m.alu(), 0, len - 0.05, 0, null, 24); ring(g, t.x, YB - 0.14, z, 0.2); pad(g, t.x, YB, z);
      });
      K.gauge(g, 0.055, -0.45, 1.42, z + 0.3); K.tube(g, [[-0.45, 1.42, z + 0.3], [-0.45, 1.2, z + 0.32], [0, 1.1, z + 0.34], [0, 1.1, 2.8]], 0.012, M.copper(), 16); if (i < 2) rbox(g, 0.05, 0.05, 2.2, m.steel(), 0.2, 1.22, z + 1.1, 0.006);
    });
    kiosk(g, 0.84, 1.5, 0.5, 0, 1.15, 3.05); rbox(g, 1.0, 0.24, 0.7, conc(), 0, 0.12, 3.05, 0.02); plate(g, ['52H', 'SF6 操作箱'], 0.5, -0.05, 1.35, 3.322, '#fca5a5'); [-0.25, 0.05].forEach(x => K.gauge(g, 0.055, x, 1.02, 3.318)); K.label(g, 'SF6 壓力   油壓', 0.42, 0.05, -0.1, 0.93, 3.3195);
    const lp = K.button(g, 0, 1.68, 3.318, led('r', 0xef4444), 0.04); lp.userData.dyn = true; lamps.push(lp);
    g.setBreaker = on => { lamps[0].material = on ? led('r', 0xef4444) : led('g', 0x22c55e); };
    g.size = { w: 3, h: 5, d: 6.8 }; return g;
  }
  // ── 計費用比流/比壓器 (MOF) ──
  function mof() {
    const g = new THREE.Group(), tk = std('cbTank', 0xaab4c0, 0.5, 0.4);
    P.forEach((z, i) => {
      stand(g, 0, z, 2.2, 0.6); rbox(g, 0.62, 0.42, 0.62, tk, 0, 2.46, z, 0.04); rbox(g, 0.7, 0.03, 0.7, steel(), 0, 2.67, z, 0.006); [-1, 1].forEach(a => [-1, 1].forEach(b => { K.bolt(g, a * 0.31, 2.695, z + b * 0.31, null, 0.014); K.torus(g, 0.03, 0.01, tk, a * 0.33, 2.56, z + b * 0.2, 'x', 14); }));
      rbox(g, 0.3, 0.22, 0.12, M.shell(), 0, 2.45, z + 0.36, 0.012); K.corners(g, 0.24, 0.16, 0, 2.45, z + 0.422, 0.009); K.label(g, '台電封印', 0.13, 0.04, 0, 2.45, z + 0.4215, '#facc15', '#111'); [-0.07, 0.07].forEach(x => cyl(g, 0.02, 1.9, m.steel(), x, 1.35, z + 0.36, null, 8)); cyl(g, 0.026, 0.07, M.red(), 0.33, 2.32, z, 'x', 12);
      collar(g, 0, 2.71, z, 0.25); insulator(g, V(0, 2.74, z), V(0, YB - 0.42, z), 0.2); cyl(g, 0.22, 0.05, steel(), 0, YB - 0.4, z, null, 28); K.boltRing(g, 0, YB - 0.365, z, 0.2, 10, 'y', 0.012); cyl(g, 0.23, 0.42, m.alu(), 0, YB - 0.14, z, null, 32); cyl(g, 0.24, 0.02, m.alu(), 0, YB + 0.08, z, null, 32); cyl(g, 0.13, 0.05, m.alu(), 0, YB + 0.11, z, null, 24); rbox(g, 0.05, 0.2, 0.01, std('winG', 0x16314a, 0.5, 0.08), 0, YB - 0.12, z + 0.231, 0.003, false);
      [-1, 1].forEach(a => { cyl(g, 0.035, 0.16, m.alu(), a * 0.29, YB, z, 'x', 14); rbox(g, 0.1, 0.1, 0.03, m.alu(), a * 0.39, YB, z, 0.006); }); K.label(g, ['R', 'S', 'T'][i], 0.12, 0.12, -0.2, 2.34, z + 0.3115, ['#dc2626', '#f5b301', '#2563eb'][i], '#fff');
    });
    g.size = { w: 1.4, h: 5, d: 5.6 }; return g;
  }
  // ── 主變壓器：本體、散熱器 + 風扇、儲油櫃、161 kV 套管、22.8 kV 電纜箱 ──
  function mainTx(side) {
    const g = new THREE.Group(), t = std('mtr', 0x6f7f8c, 0.35, 0.5), dk = std('mtrFin', 0x5a6875, 0.4, 0.5), hex = side === 'A' ? '#38bdf8' : '#4ade80';
    box(g, 7.4, 0.16, 10.8, std('bund', 0x3f4752, 0, 1), 0, 0.02, 0); [-1, 1].forEach(a => { rbox(g, 0.2, 0.5, 10.8, conc(), a * 3.7, 0.2, 0, 0.02); rbox(g, 7.6, 0.5, 0.2, conc(), 0, 0.2, a * 5.4, 0.02); });   // 防油堤
    rbox(g, 3.2, 0.4, 6, conc(), 0, 0.25, 0, 0.03); [-0.75, 0.75].forEach(x => rbox(g, 0.18, 0.14, 5.7, m.steel(), x, 0.52, 0, 0.01));
    // 本體油箱：加強肋、箱蓋法蘭與螺栓、人孔、吊耳、千斤頂座
    rbox(g, 2.5, 2.55, 5.6, t, 0, 1.87, 0, 0.04); rbox(g, 2.76, 0.05, 5.86, t, 0, 3.17, 0, 0.008); rbox(g, 2.76, 0.05, 5.86, dk, 0, 3.225, 0, 0.008); for (let i = 0; i < 24; i++) [-1, 1].forEach(a => K.bolt(g, a * 1.32, 3.262, -2.76 + i * 0.24, null, 0.018)); for (let i = 0; i < 10; i++) [-1, 1].forEach(a => K.bolt(g, -1.13 + i * 0.25, 3.262, a * 2.87, null, 0.018));
    for (let i = 0; i < 8; i++) { const z = -2.6 + i * 0.743; rbox(g, 0.12, 2.45, 0.05, dk, -1.3, 1.87, z, 0.008); if (Math.abs(z) > 1.35 && z < 1.6) rbox(g, 0.12, 2.45, 0.05, dk, 1.3, 1.87, z, 0.008); } [1.1, 2.5].forEach(y => rbox(g, 0.09, 0.05, 5.4, dk, -1.29, y, 0, 0.008));
    [-1, 1].forEach(a => [-1, 1].forEach(b => { rbox(g, 0.3, 0.12, 0.26, dk, a * 1.35, 0.75, b * 2.3, 0.01); K.torus(g, 0.09, 0.03, dk, a * 1.36, 2.85, b * 2.35, 'x', 18); })); [[0.2, -1.9], [0.2, 2.0]].forEach(([x, z]) => { cyl(g, 0.24, 0.05, dk, x, 3.27, z, null, 28); K.boltRing(g, x, 3.302, z, 0.2, 10, 'y', 0.015); });
    [-1, 1].forEach(a => {                                   // 兩端散熱器組：集油管、蝶閥、散熱片、底吹風扇
      for (let i = 0; i < 20; i++) { const x = -1.18 + i * 0.124; rbox(g, 0.028, 2.0, 1.0, dk, x, 1.95, a * 3.8, 0.012); [1.05, 2.85].forEach(y => cyl(g, 0.045, 0.9, dk, x, y, a * 3.76, 'z', 10)); } [-0.28, 0.28].forEach(dz => [1.4, 2.5].forEach(y => cyl(g, 0.012, 2.46, m.steel(), 0, y, a * (3.8 + dz), 'x', 6)));
      [1.05, 2.85].forEach(y => { cyl(g, 0.09, 2.56, t, 0, y, a * 3.24, 'x', 22); [-1, 1].forEach(s => { cyl(g, 0.12, 0.03, steel(), s * 1.28, y, a * 3.24, 'x', 22); cyl(g, 0.075, 0.5, t, s * 0.7, y, a * 3.0, 'z', 18); cyl(g, 0.12, 0.05, steel(), s * 0.7, y, a * 3.02, 'z', 22); cyl(g, 0.012, 0.16, m.steel(), s * 0.7, y + 0.16, a * 3.02, null, 8); rbox(g, 0.14, 0.014, 0.03, M.red(), s * 0.7 + 0.04, y + 0.24, a * 3.02, 0.004, false); }); });
      [[-0.78, 1.45], [0, 1.45], [0.78, 1.45], [-0.78, 2.3], [0, 2.3], [0.78, 2.3]].forEach(([x, y]) => K.fan(g, 0.34, x, y, a * 4.42, { axis: a > 0 ? 'z' : '-z', depth: 0.12, blades: 6 })); [1.02, 1.88, 2.72].forEach(y => rbox(g, 2.5, 0.05, 0.04, steel(), 0, y, a * 4.35, 0.006)); [-1.2, 1.2].forEach(x => rbox(g, 0.06, 2.4, 0.06, steel(), x, 1.65, a * 4.35, 0.006));
    });
    // 儲油櫃：端蓋、油位計、瓦斯電驛 (含隔離閥)、吸濕器
    cyl(g, 0.42, 3.5, t, 0.75, 4.35, 0, 'z', 44); [-1, 1].forEach(s => { cyl(g, 0.46, 0.04, t, 0.75, 4.35, s * 1.75, 'z', 44); cyl(g, 0.46, 0.03, dk, 0.75, 4.35, s * 1.79, 'z', 44); K.boltRing(g, 0.75, 4.35, s * 1.81, 0.43, 18, 'z', 0.016); }); [-0.8, 0.8].forEach(z => K.torus(g, 0.422, 0.014, dk, 0.75, 4.35, z, 'z', 40)); K.gauge(g, 0.16, 0.75, 4.35, 1.8); K.gauge(g, 0.16, 0.75, 4.35, -1.8, '-z');
    [-1.2, 1.2].forEach(z => { [-1, 1].forEach(a => rbox(g, 0.07, 0.75, 0.07, dk, 0.75 + a * 0.26, 3.6, z, 0.008)); rbox(g, 0.7, 0.08, 0.2, dk, 0.75, 3.95, z, 0.01); }); K.tube(g, [[0.75, 3.95, 0.5], [0.6, 3.78, 0.5], [0.2, 3.6, 0.5], [0.0, 3.25, 0.5]], 0.05, t, 16, 14); rbox(g, 0.2, 0.17, 0.15, M.shell(), 0.36, 3.67, 0.5, 0.02); rbox(g, 0.08, 0.08, 0.004, std('winG', 0x16314a, 0.5, 0.08), 0.36, 3.67, 0.578, 0.001, false);
    K.tube(g, [[1.0, 4.0, -1.4], [1.45, 3.7, -1.6], [1.5, 2.2, -1.7], [1.5, 1.75, -1.7]], 0.02, m.steel(), 18); cyl(g, 0.08, 0.34, std('silica', 0x2f6fd6, 0.05, 0.4), 1.5, 1.55, -1.7, null, 22); [1.37, 1.73].forEach(y => cyl(g, 0.092, 0.04, m.alu(), 1.5, y, -1.7, null, 22));
    // 161 kV 套管：升高座 (內含 CT)、法蘭、傘裙、頂帽；中性點套管
    P.forEach(z => { const b0 = V(-0.75, 3.22, z), tp = V(-1.0, 5.3, z), H = new THREE.Group(); H.position.copy(b0); H.quaternion.setFromUnitVectors(UP, tp.clone().sub(b0).normalize()); g.add(H); const L = tp.distanceTo(b0); cyl(H, 0.29, 0.04, steel(), 0, 0.04, 0, null, 32); K.boltRing(H, 0, 0.07, 0, 0.265, 12, 'y', 0.015); cyl(H, 0.24, 0.36, t, 0, 0.22, 0, null, 32); cyl(H, 0.28, 0.04, steel(), 0, 0.41, 0, null, 32); K.boltRing(H, 0, 0.44, 0, 0.25, 12, 'y', 0.015); rbox(H, 0.12, 0.14, 0.1, M.shell(), -0.27, 0.22, 0, 0.01); insulator(H, V(0, 0.44, 0), V(0, L - 0.16, 0), 0.19); cyl(H, 0.13, 0.16, m.alu(), 0, L - 0.09, 0, null, 26); ring(g, tp.x, 5.14, z, 0.22); pad(g, tp.x, 5.3, z); });
    cyl(g, 0.11, 0.05, steel(), -0.3, 3.27, 2.55, null, 20); K.shedPost(g, -0.3, 3.29, 2.55, 0.5, 0.09, porc(), 'y', 8); cyl(g, 0.02, 0.1, M.copper(), -0.3, 3.83, 2.55, null, 10); K.tube(g, [[-0.3, 3.86, 2.55], [-0.7, 3.8, 2.75], [-1.42, 3.2, 2.7], [-1.42, 0.3, 2.7]], 0.014, M.copper(), 20);
    // 22.8 kV 電纜箱、有載分接頭、控制箱、溫度計、洩壓閥、爬梯
    rbox(g, 0.72, 1.7, 2.5, t, 1.6, 2.1, 0, 0.025); rbox(g, 0.02, 1.6, 2.4, dk, 1.965, 2.1, 0, 0.006); for (let i = 0; i < 9; i++) [-1, 1].forEach(a => K.bolt(g, 1.98, 2.1 + a * 0.75, -1.1 + i * 0.275, 'x', 0.016)); for (let i = 0; i < 4; i++) [-1, 1].forEach(a => K.bolt(g, 1.98, 1.65 + i * 0.3, a * 1.14, 'x', 0.016)); [-0.75, -0.6, -0.45, -0.15, 0, 0.15, 0.45, 0.6, 0.75].forEach((z, i) => { cyl(g, 0.055, 1.05, M.rubber(), 1.68, 0.72, z, null, 14); cyl(g, 0.08, 0.06, m.tin(), 1.68, 1.22, z, null, 18); cyl(g, 0.058, 0.05, m.ph(Math.floor(i / 3)), 1.68, 1.05, z, null, 14); });
    kiosk(g, 0.8, 1.15, 0.34, 1.46, 1.75, 2.15, Math.PI / 2); K.label(g, '冷卻器控制箱', 0.42, 0.08, 1.6595, 2.12, 2.17, '#f8fafc', '#0f172a', Math.PI / 2); [0, 0.26, 0.52].forEach(d => K.gauge(g, 0.09, 1.25, 2.72, 1.5 + d, 'x')); rbox(g, 0.5, 1.9, 0.6, dk, 1.52, 2.0, -2.45, 0.025); cyl(g, 0.2, 0.18, dk, 1.52, 3.04, -2.45, null, 26); K.boltRing(g, 1.52, 3.14, -2.45, 0.17, 10, 'y', 0.014); K.label(g, 'OLTC ±10%', 0.4, 0.1, 1.7715, 2.4, -2.45, '#d7dbe0', '#0f172a', Math.PI / 2);
    [[-0.1, -0.9], [-0.1, 1.3]].forEach(([x, z]) => { cyl(g, 0.12, 0.05, steel(), x, 3.28, z, null, 22); cyl(g, 0.09, 0.12, m.orange(), x, 3.36, z, null, 20); }); [-0.2, 0.2].forEach(d => cyl(g, 0.018, 3.0, steel(), -1.52, 1.95, -0.37 + d, null, 8)); for (let i = 0; i < 9; i++) cyl(g, 0.014, 0.4, steel(), -1.52, 0.75 + i * 0.3, -0.37, 'z', 8); cyl(g, 0.05, 0.22, steel(), -1.35, 0.78, 1.5, 'x', 14); K.torus(g, 0.08, 0.012, M.red(), -1.47, 0.86, 1.5, 'x', 20);
    const o = side === 'A' ? -1 : 1; plate(g, [`主變壓器 MTR-${side}`, `${D.hvKV}/${D.mvKV} kV ${D.mtrMVA} MVA`], 1.7, 1.98, 2.35, 0, hex, Math.PI / 2);
    plate(g, [`MTR-${side}`], 1.1, 0, 3.52, o * 2.93, hex, o > 0 ? 0 : Math.PI); g.size = { w: 4.4, h: 5.4, d: 9 }; return g;
  }

  // 單側間隔
  function bay(root, put, item, k, s) {
    const z0 = s * ZB, hv = (tag, name, rating, role, up, down, maint) => ({ ...item('HV', k, tag + '-' + k, name + ' ' + k, rating, role, up, down, maint), front: [0, s] });
    const at = (x, y, z) => V(x, y, z0 + z);
    // 輸電鐵塔 (單回線三相) 與門型鋼構
    const f = frame(root, steel()), T = V(X.tower, 0, z0);
    lattice(f, T, V(X.tower, 13, z0), 4.2, 1.3, 7, 0.09); lattice(f, V(X.tower, 13, z0), V(X.tower, 24, z0), 1.3, 0.5, 9, 0.06);
    const arm = [[15, 3.1], [18, -3.1], [21, 3.1]];
    arm.forEach(([y, z]) => { const e = V(X.tower, y, z0 + z), q = Math.sign(z) * 0.5; [-0.5, 0.5].forEach(a => { f.s(V(X.tower + a, y, z0 + q), e, 0.05); f.s(V(X.tower + a * 0.8, y + 1.1, z0 + q), e, 0.04); }); });
    [-1, 1].forEach(a => lattice(f, at(X.gantry, 0, a * 4.1), at(X.gantry, 10, a * 4.1), 0.9, 0.6, 8, 0.05));
    lattice(f, at(X.gantry, 9.4, -4.1), at(X.gantry, 9.4, 4.1), 0.7, 0.7, 8, 0.045);
    f.s(at(X.gantry, 10, 4.1), at(X.gantry, 12.5, 4.1), 0.04); f.s(at(X.gantry, 10, -4.1), at(X.gantry, 12.5, -4.1), 0.04);
    f.done();
    [-1, 1].forEach(a => [-1, 1].forEach(b => box(root, 0.9, 0.5, 0.9, conc(), X.tower + a * 2.1, 0.2, z0 + b * 2.1)));
    [-1, 1].forEach(a => box(root, 1.4, 0.4, 1.4, conc(), X.gantry, 0.15, z0 + a * 4.1));
    // 架空導線：遠方 → 鐵塔 → 門型鋼構 → 引下線
    P.forEach((z, i) => {
      const [y, za] = arm[i === 0 ? 1 : i === 1 ? 0 : 2], tip = at(X.tower, y, za), w = at(X.tower - 1.7, y - 0.3, za), e = at(X.tower + 1.7, y - 0.3, za), gq = at(X.gantry - 0.4, 9.4, z), gw = at(X.gantry - 2.0, 9.6, z);
      insulator(root, tip, w, 0.14, poly()); insulator(root, tip, e, 0.14, poly()); insulator(root, gq, gw, 0.14, poly());
      wire(root, sag(at(X.tower - 48, y + 1, za), w, 2.6), k); wire(root, [w, at(X.tower, y - 1.7, za), e], k); wire(root, sag(e, gw, 0.7), k);
      wire(root, [gw, at(X.gantry - 0.6, 8.0, z), at(X.gantry + 1.2, 6.2, z), at(X.la - 0.75, YB, z)], k);
      // 硬母線 (隔離開關刀臂處留空)
      [[X.la - 0.75, X.ds - 1], [X.ds + 1, X.cb - 1.3], [X.cb + 1.3, X.mof]].forEach(([a, b]) => wire(root, [at(a, YB, z), at(b, YB, z)], k, 0.05));
      wire(root, [at(X.mof, YB + 0.1, z), at(X.mof + 2, YB + 0.05, z), at(X.mtr - 1.0, 5.35, z)], k);
    });
    wire(root, sag(at(X.tower - 48, 25, 0), at(X.tower, 24, 0), 1.6), 'G', 0.02); wire(root, sag(at(X.tower, 24, 0), at(X.gantry, 12.5, 4.1), 0.4), 'G', 0.02);   // 架空地線

    put(arrester(), X.la, z0, 0, hv('LA', '避雷器與比壓器', `LA 144 kV · CVT ${D.hvKV} kV`, '抑制雷擊突波，並量測線路電壓供保護與同步', `${D.hvKV} kV 線路 ${k}`, 'DS-' + k, '洩漏電流量測、礙子清掃'));
    put(disconnector(), X.ds, z0, 0, hv('DS', '隔離開關', '170 kV · 1200 A · 附接地刀', '檢修時提供可見斷開點；只能在斷路器開路後操作', 'LA-' + k, '52H-' + k, '接觸電阻、刀臂對心與連鎖確認'));
    put(breaker(), X.cb, z0, 0, hv('52H', 'SF6 斷路器', '170 kV · 1200 A · 40 kA', '線路或主變壓器故障時跳脫', 'DS-' + k, 'MOF-' + k, 'SF6 壓力與純度、動作時間、接觸電阻'));
    put(mof(), X.mof, z0, 0, hv('MOF', '計費用 MOF', `${D.hvKV} kV CT/PT`, '台電計費計量點', '52H-' + k, 'MTR-' + k, '由台電封印與校驗'));
    put(mainTx(k), X.mtr, z0, 0, hv('MTR', '主變壓器', `${D.hvKV}/${D.mvKV} kV · ${D.mtrMVA} MVA · ONAN/ONAF`, '特高壓降為 22.8 kV；全廠共用，本機房只用其中一部分，單台可帶全載', 'MOF-' + k, 'MV-U' + k, '油中氣體分析、油溫繞組溫度、瓦斯電驛與風扇測試'));
    // 22.8 kV 地下電纜溝
    run(root, [[X.mtr + 1.7, 0.1, z0], [-16, 0.1, z0], [-16, 0.1, s * 3.75], [-11.3, 0.1, s * 3.75]], { kind: 'floor', group: 'mv' + k, color: '#f59e0b' });
    sprite(root, [`${D.hvKV} kV 線路 ${k}`, '輸電鐵塔引入'], X.gantry, 13.6, z0, '#fca5a5', 2.2);
    sprite(root, [`主變壓器 MTR-${k}`, `${D.hvKV}/${D.mvKV} kV · ${D.mtrMVA} MVA`], X.mtr, 7.2, z0, k === 'A' ? '#38bdf8' : '#4ade80', 1.8);
  }

  function build(root, put, item) {
    const W = YARD.x1 - YARD.x0, cx = (YARD.x0 + YARD.x1) / 2;
    const gt = canvasTex(256, 256, c => { c.fillStyle = '#4b535e'; c.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { const v = 60 + (i * 37) % 70; c.fillStyle = `rgb(${v},${v + 6},${v + 14})`; c.fillRect((i * 97.3) % 256, (i * 57.7) % 256, 3, 3); } });
    gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.repeat.set(W / 3, YARD.z * 2 / 3);
    const gr = new THREE.Mesh(new THREE.PlaneGeometry(W, YARD.z * 2), new THREE.MeshStandardMaterial({ map: gt, roughness: 1 })); gr.rotation.x = -Math.PI / 2; gr.position.set(cx, -0.005, 0); gr.receiveShadow = true; root.add(gr);      // 碎石場
    box(root, W, 0.04, 3.2, std('road', 0x2b313a, 0, 0.95), cx, 0.005, 0, false);                                                                          // 維修道路
    ['A', 'B'].forEach((k, i) => bay(root, put, item, k, i ? 1 : -1));
    // 主變防火牆 (擋在兩台中間、道路兩側)
    [-1, 1].forEach(a => box(root, 8.4, 5.6, 0.3, conc(), X.mtr, 2.8, a * 1.75));
    // 控制室
    const h = X.house, wl = std('houseW', 0xb9c0c8, 0, 0.85);
    box(root, 5, 3.4, 8.4, wl, h, 1.7, 0); box(root, 5.5, 0.22, 8.9, conc(), h, 3.5, 0); rbox(root, 0.05, 2.2, 1.1, M.sst(), h - 2.52, 1.1, 0, 0.01); [-0.57, 0.57].forEach(z => rbox(root, 0.09, 2.28, 0.06, steel(), h - 2.51, 1.14, z, 0.008)); rbox(root, 0.09, 0.06, 1.2, steel(), h - 2.51, 2.25, 0, 0.008); rbox(root, 0.7, 0.06, 1.5, steel(), h - 2.85, 2.42, 0, 0.01); rbox(root, 0.05, 0.03, 0.16, m.alu(), h - 2.57, 1.05, 0.42, 0.008); rbox(root, 0.9, 0.12, 1.5, conc(), h - 2.95, 0.06, 0, 0.02);
    [-2.8, 2.8].forEach(z => box(root, 0.05, 0.9, 1.6, std('win', 0x1e3a5f, 0.6, 0.2), h - 2.52, 1.9, z)); [-2.8, 2.8].forEach(z => { [-0.82, 0.82].forEach(q => rbox(root, 0.08, 1.02, 0.05, m.alu(), h - 2.53, 1.9, z + q, 0.006)); [-0.48, 0.48].forEach(q => rbox(root, 0.08, 0.05, 1.68, m.alu(), h - 2.53, 1.9 + q, z, 0.006)); rbox(root, 0.07, 0.92, 0.04, m.alu(), h - 2.53, 1.9, z, 0.006); });
    [-2.5, 2.5].forEach(z => { rbox(root, 1.2, 0.7, 1.2, M.shell(), h, 4.0, z, 0.02); K.fan(root, 0.45, h, 4.37, z, { axis: 'y', depth: 0.06, blades: 5 }); [-1, 1].forEach(s => K.louver(root, 1.0, 0.5, h + s * 0.602, 4.0, z, { rotY: s * Math.PI / 2 })); [-0.5, 0.5].forEach(q => rbox(root, 0.1, 0.06, 1.3, steel(), h + q, 3.64, z, 0.008)); });
    plate(root, ['變電站控制室', '保護電驛 · SCADA · 直流電源'], 2.6, h - 2.56, 2.85, 0, '#fca5a5', -Math.PI / 2);
    // 圍籬、避雷針
    const f = frame(root, steel()), ft = canvasTex(64, 64, c => { c.strokeStyle = '#aeb8c4'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, 0); c.lineTo(64, 64); c.moveTo(64, 0); c.lineTo(0, 64); c.stroke(); });
    const side = (x0, z0, x1, z1) => {
      const a = V(x0, 0, z0), b = V(x1, 0, z1), L = a.distanceTo(b), n = Math.round(L / 3); for (let i = 0; i <= n; i++) { const p = a.clone().lerp(b, i / n); f.s(p, p.clone().setY(2.5), 0.04); } f.s(a.clone().setY(2.4), b.clone().setY(2.4), 0.025);
      const t = ft.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(L * 3, 7);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(L, 2.3), new THREE.MeshStandardMaterial({ map: t, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })); m.position.set((x0 + x1) / 2, 1.2, (z0 + z1) / 2); m.rotation.y = Math.abs(x1 - x0) > 0.1 ? 0 : Math.PI / 2; root.add(m);
    };
    const { x0, x1, z } = YARD; side(x0, -z, x1, -z); side(x0, z, x1, z); side(x0, -z, x0, z); side(x1, -z, x1, z);
    [[-52.5, -13], [-52.5, 13], [-18, -13], [-18, 13]].forEach(([x, zz]) => { f.s(V(x, 0, zz), V(x, 10, zz), 0.12); f.s(V(x, 10, zz), V(x, 17, zz), 0.06); });
    f.done();
    plate(root, ['⚠ 高壓危險', `${D.hvKV} kV 非工作人員禁止進入`], 2.2, -36, 1.5, z + 0.06, '#facc15');
    MepKit.setFlow({ hvG: 0 });
  }
  return { build, X, YARD };
})();
