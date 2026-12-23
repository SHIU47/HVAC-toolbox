// ═══════════════════════════════════════════════════════════════════
// 161 kV 特高壓變電站 (戶外 AIS)：輸電鐵塔 → 門型鋼構 → 避雷器/CVT → 隔離開關
//   → SF6 斷路器 → MOF → 主變壓器 161/22.8 kV → 22.8 kV 電纜溝進機房
// 採「線路—變壓器」單元接線，A/B 兩回線各自獨立；電力由西 (−x) 往東
// ═══════════════════════════════════════════════════════════════════
const Substation = (() => {
  const { M, V, led, std, box, cyl, plate, sprite, canvasTex, flowMat, scaleV, run } = MepKit, D = POWER.D;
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
  const stand = (g, x, z, h, w = 0.5) => { box(g, w + 0.35, 0.2, w + 0.35, conc(), x, 0.1, z); [-1, 1].forEach(a => [-1, 1].forEach(b => box(g, 0.07, h - 0.2, 0.07, steel(), x + a * w / 2, (h + 0.2) / 2, z + b * w / 2))); box(g, w + 0.12, 0.08, w + 0.12, steel(), x, h, z); [0.35, 0.7].forEach(t => [-1, 1].forEach(b => box(g, w, 0.05, 0.04, steel(), x, h * t, z + b * w / 2))); };
  const ring = (g, x, y, z, r = 0.26) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.025, 8, 24), M.metal()); m.rotation.x = Math.PI / 2; m.position.set(x, y, z); g.add(m); };

  // ── 避雷器 + 電容式比壓器 ──
  function arrester() {
    const g = new THREE.Group();
    P.forEach(z => {
      stand(g, -0.75, z, 2.5); insulator(g, V(-0.75, 2.55, z), V(-0.75, YB - 0.08, z), 0.11, poly()); ring(g, -0.75, YB - 0.35, z);
      stand(g, 0.75, z, 2.1); box(g, 0.5, 0.5, 0.5, steel(), 0.75, 2.4, z); insulator(g, V(0.75, 2.65, z), V(0.75, YB - 0.08, z), 0.16);
    });
    g.size = { w: 2.6, h: 5, d: 5.6 }; return g;
  }
  // ── 水平中心開啟式隔離開關：setBreaker 會轉動刀臂 ──
  function disconnector() {
    const g = new THREE.Group(), arms = [];
    P.forEach(z => {
      [-1, 1].forEach(a => { stand(g, a, z, 2.5, 0.4); insulator(g, V(a, 2.55, z), V(a, YB - 0.1, z), 0.14); });
      box(g, 2.5, 0.14, 0.2, steel(), 0, 2.5, z);
      [-1, 1].forEach(a => { const p = new THREE.Group(); p.position.set(a, YB, z); box(p, 0.22, 0.12, 0.2, M.metal(), 0, 0, 0); box(p, 1.0, 0.07, 0.07, M.metal(), -a * 0.5, 0, 0); p.userData.a = a; arms.push(p); g.add(p); });
    });
    cyl(g, 0.03, 4.6, steel(), 1.25, 1.2, 0, null, 8).rotation.x = Math.PI / 2; box(g, 0.35, 0.6, 0.3, M.shell(), 1.35, 1.2, 2.5);
    g.setBreaker = on => arms.forEach(p => { p.rotation.y = on ? 0 : p.userData.a * 1.45; });
    g.size = { w: 3.2, h: 5, d: 5.8 }; return g;
  }
  // ── 罐式 SF6 斷路器 ──
  function breaker() {
    const g = new THREE.Group(), tank = std('cbTank', 0xaab4c0, 0.5, 0.4), lamps = [];
    P.forEach(z => {
      box(g, 1.9, 0.2, 0.9, conc(), 0, 0.1, z); [-0.6, 0.6].forEach(x => box(g, 0.1, 1.2, 0.6, steel(), x, 0.8, z));
      cyl(g, 0.34, 1.9, tank, 0, 1.7, z, 'x', 24); [-0.98, 0.98].forEach(x => cyl(g, 0.38, 0.07, steel(), x, 1.7, z, 'x', 24));
      [-1, 1].forEach(a => { const b = V(a * 0.5, 2.0, z), t = V(a * 1.3, YB - 0.05, z), q = b.clone().lerp(t, 0.22); cyl(g, 0.19, 0.6, tank, b.x + a * 0.08, 2.2, z, null, 18).quaternion.setFromUnitVectors(UP, t.clone().sub(b).normalize()); insulator(g, q, t, 0.17); ring(g, t.x, YB - 0.02, z, 0.12); });
    });
    box(g, 0.8, 1.5, 0.5, M.shell(), 0, 1.15, 3.05); plate(g, ['52H', 'SF6 操作箱'], 0.55, 0, 1.35, 3.305, '#fca5a5');
    lamps.push(cyl(g, 0.05, 0.03, led('r', 0xef4444), 0, 1.72, 3.31, 'z'));
    g.setBreaker = on => { lamps[0].material = on ? led('r', 0xef4444) : led('g', 0x22c55e); };
    g.size = { w: 3, h: 5, d: 6.8 }; return g;
  }
  // ── 計費用比流/比壓器 (MOF) ──
  function mof() {
    const g = new THREE.Group();
    P.forEach(z => { stand(g, 0, z, 2.2, 0.6); box(g, 0.6, 0.45, 0.6, std('cbTank', 0xaab4c0, 0.5, 0.4), 0, 2.48, z); insulator(g, V(0, 2.7, z), V(0, YB - 0.35, z), 0.2); cyl(g, 0.24, 0.5, M.metal(), 0, YB - 0.1, z, null, 20); });
    g.size = { w: 1.4, h: 5, d: 5.6 }; return g;
  }
  // ── 主變壓器：本體、散熱器 + 風扇、儲油櫃、161 kV 套管、22.8 kV 電纜箱 ──
  function mainTx(side) {
    const g = new THREE.Group(), t = std('mtr', 0x6f7f8c, 0.35, 0.5), dk = std('mtrFin', 0x5a6875, 0.4, 0.5);
    box(g, 7.4, 0.16, 10.8, std('bund', 0x3f4752, 0, 1), 0, 0.02, 0); [-1, 1].forEach(a => { box(g, 0.2, 0.5, 10.8, conc(), a * 3.7, 0.2, 0); box(g, 7.6, 0.5, 0.2, conc(), 0, 0.2, a * 5.4); });   // 防油堤
    box(g, 3.2, 0.5, 6, conc(), 0, 0.3, 0); box(g, 2.5, 2.6, 5.6, t, 0, 1.9, 0); box(g, 2.7, 0.12, 5.8, dk, 0, 3.22, 0);
    for (let i = 0; i < 7; i++) [-1, 1].forEach(a => box(g, 0.08, 2.4, 0.12, dk, a * 1.28, 1.9, -2.4 + i * 0.8));
    [-1, 1].forEach(a => {                                   // 兩端散熱器組
      for (let i = 0; i < 14; i++) box(g, 0.05, 2.1, 1.1, dk, -1.15 + i * 0.177, 1.95, a * 3.75);
      [1.05, 2.85].forEach(y => { cyl(g, 0.08, 2.5, t, 0, y, a * 3.25, 'x', 12); cyl(g, 0.08, 0.6, t, 0, y, a * 3.0, 'z', 12); });
      [-0.75, 0, 0.75].forEach(x => { cyl(g, 0.34, 0.1, M.dark(), x, 1.6, a * 4.38, 'z', 24); cyl(g, 0.09, 0.12, M.metal(), x, 1.6, a * 4.39, 'z', 12); for (let b = 0; b < 4; b++) { const f = box(g, 0.56, 0.09, 0.02, M.metal(), x, 1.6, a * 4.44, false); f.rotation.z = b * Math.PI / 4; } });
    });
    cyl(g, 0.42, 3.6, t, 0.75, 4.35, 0, 'z', 28); [-1.2, 1.2].forEach(z => box(g, 0.12, 0.75, 0.3, dk, 0.75, 3.6, z)); cyl(g, 0.05, 1.0, dk, 0.2, 3.7, 0.6);      // 儲油櫃、瓦斯電驛管
    P.forEach(z => { cyl(g, 0.26, 0.4, t, -0.75, 3.45, z, null, 20); insulator(g, V(-0.75, 3.62, z), V(-1.0, 5.3, z), 0.19); ring(g, -1.0, 5.32, z, 0.12); });
    box(g, 0.7, 1.7, 2.6, t, 1.6, 2.1, 0); [-0.5, 0, 0.5].forEach(z => cyl(g, 0.1, 1.2, M.rubber(), 1.7, 0.7, z));                                           // 22.8 kV 電纜箱
    box(g, 0.35, 1.2, 0.9, M.shell(), 1.45, 1.6, 2.2);
    const o = side === 'A' ? -1 : 1; plate(g, [`主變壓器 MTR-${side}`, `${D.hvKV}/${D.mvKV} kV ${D.mtrMVA} MVA`], 1.9, 1.96, 2.4, 0, side === 'A' ? '#38bdf8' : '#4ade80', Math.PI / 2);
    plate(g, [`MTR-${side}`], 1.1, 0, 3.75, o * 2.9, side === 'A' ? '#38bdf8' : '#4ade80', o > 0 ? 0 : Math.PI);
    g.size = { w: 4.4, h: 5.4, d: 9 }; return g;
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
    box(root, 5, 3.4, 8.4, wl, h, 1.7, 0); box(root, 5.5, 0.22, 8.9, conc(), h, 3.5, 0); box(root, 0.06, 2.2, 1.1, M.sst(), h - 2.52, 1.1, 0);
    [-2.8, 2.8].forEach(z => box(root, 0.05, 0.9, 1.6, std('win', 0x1e3a5f, 0.6, 0.2), h - 2.52, 1.9, z)); [-2.5, 2.5].forEach(z => box(root, 1.2, 0.7, 1.2, M.shell(), h, 3.95, z));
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
