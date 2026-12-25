// ═══════════════════════════════════════════════════════════════════
// 細部零件庫：螺栓、百葉、把手、端子、匯流排、礙子、風扇、儀表…
// 座標皆為父物件局部座標，+z 為正面；小零件不投影，避免拖慢陰影計算
// ═══════════════════════════════════════════════════════════════════
const MepParts = (() => {
  const { V, M, std, led, box, rbox, cyl, add, canvasTex, FONT } = MepKit;
  const geos = {}, tex = {}, PH = [0xdc2626, 0xf5b301, 0x2563eb];
  const G = (k, f) => geos[k] || (geos[k] = f());
  const m = {
    zinc: () => std('zinc', 0xaeb6c0, 0.55, 0.45), black: () => std('blk', 0x1b1f26, 0.2, 0.55), hole: () => std('hole', 0x05070a, 0, 1), epoxy: () => std('epoxy', 0x8f3a2c, 0.05, 0.42),
    duct: () => std('duct', 0x8b949e, 0.05, 0.7), orange: () => std('orange', 0xea6a12, 0.1, 0.5), blue: () => std('blue', 0x1d5fd0, 0.2, 0.45), cream: () => std('cream', 0xe9e4d4, 0.05, 0.45),
    alu: () => std('alu', 0xc9d0d8, 0.85, 0.32), steel: () => std('steelD', 0x59626e, 0.75, 0.42), tin: () => std('tin', 0xd7dbe0, 0.9, 0.25), ph: i => std('phs' + i, PH[i], 0.1, 0.45),
  };
  const put = (p, g, mat, x, y, z) => add(p, g, mat, x, y, z, false);
  const bolt = (p, x, y, z, axis = 'z', r = 0.007, mat = M.metal()) => { const b = cyl(p, r, r * 1.3, mat, x, y, z, axis, 6); b.castShadow = false; return b; };
  const corners = (p, w, h, x, y, z, r) => [-1, 1].forEach(a => [-1, 1].forEach(b => bolt(p, x + a * w / 2, y + b * h / 2, z, 'z', r)));
  // 法蘭圓周螺栓；axis 為圓周法線
  function boltRing(p, x, y, z, R, n, axis = 'y', r = 0.01) {
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, c = Math.cos(a) * R, s = Math.sin(a) * R; bolt(p, x + (axis === 'x' ? 0 : c), y + (axis === 'y' ? 0 : s), z + (axis === 'z' ? 0 : axis === 'x' ? c : s), axis === 'y' ? null : axis, r); }
  }
  function tube(p, pts, r, mat, seg = 14, rad = 8, sh = false) {
    const c = new THREE.CatmullRomCurve3(pts.map(q => V(...q)), false, 'catmullrom', 0.3); return add(p, new THREE.TubeGeometry(c, seg, r, rad), mat, 0, 0, 0, sh);
  }
  const torus = (p, R, r, mat, x, y, z, axis = 'z', s = 24) => { const t = put(p, G(`t${R},${r},${s}`, () => new THREE.TorusGeometry(R, r, 6, s)), mat, x, y, z); if (axis === 'y') t.rotation.x = Math.PI / 2; if (axis === 'x') t.rotation.y = Math.PI / 2; return t; };

  // 礙子：n 片傘裙，a→b 方向由 axis 決定，(x,y,z) 為底端
  function shedPost(p, x, y, z, len, r, mat = m.epoxy(), axis = 'y', n = Math.max(3, Math.round(len / 0.045))) {
    const g = G(`s${len.toFixed(3)},${r},${n}`, () => { const q = [new THREE.Vector2(0.0005, 0), new THREE.Vector2(r * 0.6, 0)]; for (let i = 0; i < n; i++) { const a = len * i / n, s = len / n; q.push(new THREE.Vector2(r * 0.6, a + s * 0.25), new THREE.Vector2(r, a + s * 0.42), new THREE.Vector2(r, a + s * 0.52), new THREE.Vector2(r * 0.6, a + s * 0.8)); } q.push(new THREE.Vector2(r * 0.6, len), new THREE.Vector2(0.0005, len)); return new THREE.LatheGeometry(q, 14); });
    const o = put(p, g, mat, x, y, z); if (axis === 'z') o.rotation.x = Math.PI / 2; if (axis === 'x') o.rotation.z = -Math.PI / 2; return o;
  }
  // 百葉：黑底 + 斜葉片 + 外框
  function louver(p, w, h, x, y, z, { n = Math.max(3, Math.round(h / 0.03)), mat = M.shell(), frame = true, rotY = 0 } = {}) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY; p.add(g);
    put(g, MepKit.boxG(w, h, 0.002), m.hole(), 0, 0, 0.001);
    for (let i = 0; i < n; i++) put(g, MepKit.boxG(w - 0.01, h / n * 0.85, 0.003), mat, 0, h / 2 - (i + 0.5) * h / n, 0.008).rotation.x = -0.6;
    if (frame) { [-1, 1].forEach(s => { put(g, MepKit.boxG(0.012, h + 0.024, 0.014), mat, s * (w / 2 + 0.006), 0, 0.006); put(g, MepKit.boxG(w, 0.012, 0.014), mat, 0, s * (h / 2 + 0.006), 0.006); }); }
    return g;
  }
  // 沖孔網 (貼圖，密度固定 12 mm)
  function perf(p, w, h, x, y, z, rotY = 0) {
    const mat = tex.perf || (tex.perf = (() => { const t = canvasTex(32, 32, g => { g.fillStyle = '#7b8592'; g.fillRect(0, 0, 32, 32); g.fillStyle = '#05070a'; [[8, 8], [24, 24]].forEach(([a, b]) => { g.beginPath(); g.arc(a, b, 6.5, 0, 7); g.fill(); }); }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return new THREE.MeshStandardMaterial({ map: t, metalness: 0.4, roughness: 0.5 }); })());
    const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * w / 0.024, uv.getY(i) * h / 0.024);
    const o = put(p, g, mat, x, y, z); o.rotation.y = rotY; return o;
  }
  // 小標籤：全部畫在同一張圖集，合併後只佔一次繪製
  const atlas = { N: 2048, x: 0, y: 0, row: 0, g: null, mat: null };
  function label(p, text, w, h, x, y, z, bg = '#f8fafc', fg = '#0f172a', rotY = 0) {
    if (!atlas.mat) { const t = canvasTex(atlas.N, atlas.N, g => { atlas.g = g; }); atlas.mat = new THREE.MeshBasicMaterial({ map: t }); }
    const geo = G(['L', text, w, h, bg, fg].join('|'), () => {
      const H = 52 * text.split('\n').length, W = Math.min(420, Math.round(H * w / h)), N = atlas.N, g = atlas.g;
      if (atlas.x + W > N) { atlas.x = 0; atlas.y += atlas.row + 4; atlas.row = 0; } const ox = atlas.x, oy = atlas.y; atlas.x += W + 4; atlas.row = Math.max(atlas.row, H);
      if (oy + H > N) console.error('標籤圖集已滿', text);
      g.fillStyle = bg; g.fillRect(ox, oy, W, H); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; const L = text.split('\n'); L.forEach((s, i) => { g.font = `bold ${H / L.length * 0.68}px ${FONT}`; g.fillText(s, ox + W / 2, oy + H * (i + 0.54) / L.length, W - 14); });
      const o = new THREE.PlaneGeometry(w, h), uv = o.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, (ox + 1 + uv.getX(i) * (W - 2)) / N, 1 - (oy + 1 + (1 - uv.getY(i)) * (H - 2)) / N); return o;
    });
    const o = put(p, geo, atlas.mat, x, y, z); o.rotation.y = rotY; return o;
  }
  const warn = (p, w, x, y, z, t = '⚠ 高壓危險', rotY = 0) => label(p, t, w, w * 0.4, x, y, z, '#facc15', '#111827', rotY);

  // 旋轉式門把：底座 + 壓柄 + 鎖孔
  function handle(p, x, y, z) { rbox(p, 0.036, 0.25, 0.014, m.black(), x, y, z + 0.007, 0.005, false); rbox(p, 0.022, 0.17, 0.016, m.alu(), x, y - 0.02, z + 0.026, 0.005, false); cyl(p, 0.009, 0.012, m.alu(), x, y + 0.095, z + 0.018, 'z', 10); }
  function hinge(p, x, y, z) { cyl(p, 0.009, 0.08, m.steel(), x, y, z, null, 8); put(p, MepKit.boxG(0.03, 0.06, 0.004), m.steel(), x + 0.015, y, z - 0.003); }
  function eyebolt(p, x, y, z) { cyl(p, 0.014, 0.012, m.steel(), x, y + 0.006, z, null, 8); torus(p, 0.02, 0.006, m.steel(), x, y + 0.034, z, 'z', 12); }
  function button(p, x, y, z, mat, r = 0.013) { cyl(p, r * 1.35, 0.008, m.alu(), x, y, z + 0.004, 'z', 14); return cyl(p, r, 0.016, mat, x, y, z + 0.01, 'z', 14); }
  function selector(p, x, y, z, a = 0.6) { cyl(p, 0.02, 0.012, m.black(), x, y, z + 0.006, 'z', 16); rbox(p, 0.009, 0.034, 0.016, m.black(), x, y, z + 0.018, 0.002, false).rotation.z = a; }
  // 儀表 (表盤貼圖 + 金屬圈)
  function gauge(p, r, x, y, z, axis = 'z') {
    const mat = tex.gauge || (tex.gauge = new THREE.MeshBasicMaterial({ map: canvasTex(128, 128, g => { g.fillStyle = '#f8fafc'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#111'; g.lineWidth = 3; for (let i = 0; i <= 10; i++) { const a = 2.36 + i * 0.471; g.beginPath(); g.moveTo(64 + 50 * Math.cos(a), 64 + 50 * Math.sin(a)); g.lineTo(64 + 40 * Math.cos(a), 64 + 40 * Math.sin(a)); g.stroke(); } g.strokeStyle = '#dc2626'; g.lineWidth = 5; g.beginPath(); g.moveTo(64, 64); g.lineTo(88, 34); g.stroke(); g.fillStyle = '#111'; g.beginPath(); g.arc(64, 64, 7, 0, 7); g.fill(); }) }));
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = { z: 0, x: Math.PI / 2, '-x': -Math.PI / 2, '-z': Math.PI }[axis]; p.add(g);
    cyl(g, r, 0.03, m.black(), 0, 0, 0.015, 'z', 20); torus(g, r, r * 0.1, m.alu(), 0, 0, 0.03); put(g, G('cg' + r, () => new THREE.CircleGeometry(r * 0.94, 20)), mat, 0, 0, 0.032); return g;
  }

  // ── 盤內元件 ───────────────────────────────────────────
  const plate3 = (p, w, h, x, y, z) => { put(p, MepKit.boxG(w, h, 0.004), m.zinc(), x, y, z); corners(p, w - 0.04, h - 0.04, x, y, z + 0.004, 0.005); };
  function duct(p, w, h, x, y, z) {      // 線槽 (w>h 為水平)
    put(p, MepKit.boxG(w, h, 0.045), m.duct(), x, y, z + 0.022); const hz = w > h, L = hz ? w : h, n = Math.floor(L / 0.025);
    for (let i = 0; i < n; i++) { const o = -L / 2 + (i + 0.5) * L / n; put(p, hz ? MepKit.boxG(0.006, h + 0.002, 0.03) : MepKit.boxG(w + 0.002, 0.006, 0.03), m.hole(), x + (hz ? o : 0), y + (hz ? 0 : o), z + 0.018); }
  }
  function mcbRow(p, n, x, y, z, pitch = 0.02) {     // DIN 軌小型斷路器
    put(p, MepKit.boxG(n * pitch + 0.05, 0.035, 0.008), m.alu(), x, y, z + 0.004);
    for (let i = 0; i < n; i++) { const a = x + (i - (n - 1) / 2) * pitch; put(p, MepKit.boxG(pitch * 0.92, 0.075, 0.045), m.cream(), a, y, z + 0.03); put(p, MepKit.boxG(pitch * 0.5, 0.016, 0.014), m.black(), a, y + 0.004, z + 0.058); bolt(p, a, y + 0.03, z + 0.053, 'z', 0.003); bolt(p, a, y - 0.03, z + 0.053, 'z', 0.003); }
  }
  function terminals(p, n, x, y, z, pitch = 0.012) {
    put(p, MepKit.boxG(n * pitch + 0.03, 0.03, 0.006), m.alu(), x, y, z + 0.003);
    for (let i = 0; i < n; i++) put(p, MepKit.boxG(pitch * 0.85, 0.042, 0.03), i % 8 === 7 ? M.green() : i % 8 === 6 ? m.blue() : m.duct(), x + (i - (n - 1) / 2) * pitch, y, z + 0.02);
  }
  function wires(p, x, y0, y1, z, n, cols = [0xdc2626, 0x111827, 0x2563eb, 0xf5b301], pitch = 0.009) { for (let i = 0; i < n; i++) { const a = x + (i - (n - 1) / 2) * pitch; tube(p, [[a, y0, z], [a + 0.004, (y0 + y1) / 2, z + 0.012], [a, y1, z]], 0.0028, std('w' + cols[i % cols.length], cols[i % cols.length], 0, 0.6), 5, 5); } }
  function pcb(p, w, h, x, y, z) {
    const mat = tex.pcb || (tex.pcb = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1, map: canvasTex(256, 256, g => { g.fillStyle = '#14532d'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#3f9a63'; g.lineWidth = 2; for (let i = 0; i < 26; i++) { const a = (i * 71) % 250, b = (i * 43) % 250; g.beginPath(); g.moveTo(a, b); g.lineTo(a, (b + 60) % 256); g.lineTo((a + 50) % 256, (b + 60) % 256); g.stroke(); } for (let i = 0; i < 16; i++) { g.fillStyle = i % 4 ? '#0b0f14' : '#c9a227'; g.fillRect((i * 61) % 220 + 8, (i * 97) % 225 + 6, 16 + (i * 7) % 20, 10 + (i * 5) % 16); } }) }));
    put(p, MepKit.boxG(w, h, 0.004), mat, x, y, z + 0.008); corners(p, w - 0.015, h - 0.015, x, y, z + 0.012, 0.004);
    [[-0.25, 0.2], [0.2, -0.1], [-0.1, -0.28]].forEach(([a, b], i) => put(p, MepKit.boxG(w * 0.2, h * 0.16, 0.014), i ? m.black() : m.alu(), x + a * w, y + b * h, z + 0.016));
  }
  // 銅排：可選兩端螺栓與絕緣套管顏色
  function busbar(p, w, h, d, x, y, z, { mat = M.copper(), sleeve, n = 2 } = {}) {
    rbox(p, w, h, d, mat, x, y, z, 0.002); const vt = h > w, L = vt ? h : w;
    if (sleeve) put(p, vt ? MepKit.boxG(w + 0.006, L - 0.14, d + 0.006) : MepKit.boxG(L - 0.14, h + 0.006, d + 0.006), sleeve, x, y, z);
    if (n) [-1, 1].forEach(s => { for (let i = 0; i < n; i++) { const o = s * (L / 2 - 0.018 - i * 0.03); bolt(p, x + (vt ? 0 : o), y + (vt ? o : 0), z + d / 2 + 0.003, 'z', 0.008); } });
  }
  function fan(p, r, x, y, z, { axis = 'z', blades = 7, depth = 0.05, mat = m.black(), parent } = {}) {
    const g = new THREE.Group(); g.position.set(x, y, z); if (axis === 'x') g.rotation.y = Math.PI / 2; if (axis === '-z') g.rotation.y = Math.PI; if (axis === 'y') g.rotation.x = -Math.PI / 2; p.add(g);
    put(g, G(`fs${r},${depth}`, () => new THREE.CylinderGeometry(r, r, depth, 24, 1, true)), std('shroud', 0x20262e, 0.4, 0.5, { side: THREE.DoubleSide }), 0, 0, 0).rotation.x = Math.PI / 2;
    put(g, G('fb' + r, () => new THREE.CircleGeometry(r, 24)), m.hole(), 0, 0, -depth / 2 + 0.002);
    torus(g, r, r * 0.05, mat, 0, 0, depth / 2); cyl(g, r * 0.26, depth * 0.8, mat, 0, 0, 0, 'z', 14);
    for (let i = 0; i < blades; i++) { const b = new THREE.Group(); b.rotation.z = i / blades * Math.PI * 2; g.add(b); put(b, MepKit.boxG(r * 0.36, r * 0.7, 0.004), m.duct(), 0, r * 0.58, 0).rotation.y = 0.55; }
    [0.35, 0.6, 0.82].forEach(k => torus(g, r * k, r * 0.012 + 0.0015, m.alu(), 0, 0, depth / 2 + 0.006, 'z', 20)); [0, 1, 2, 3].forEach(i => { put(g, MepKit.boxG(r * 2, 0.004, 0.004), m.alu(), 0, 0, depth / 2 + 0.006).rotation.z = i * Math.PI / 4; });
    return g;
  }
  // 電力電纜終端 (傘裙 + 線耳 + 相色環)，(x,y,z) 為底部
  function termination(p, x, y, z, len, i, r = 0.022) {
    cyl(p, r, len * 0.45, M.rubber(), x, y + len * 0.22, z, null, 12); cyl(p, r * 1.15, 0.03, m.ph(i), x, y + len * 0.36, z, null, 12); shedPost(p, x, y + len * 0.42, z, len * 0.45, r * 2, std('epdm', 0x7c8794, 0.05, 0.6), 'y', 4); cyl(p, r * 0.5, len * 0.12, M.copper(), x, y + len * 0.92, z, null, 10); rbox(p, r * 1.6, 0.05, 0.008, m.tin(), x, y + len, z, 0.002, false); bolt(p, x, y + len + 0.005, z + 0.007, 'z', 0.009);
  }
  // 疊片鐵心 + 線圈 (電抗器/小變壓器)
  function reactor(p, w, h, d, x, y, z, n = 3) {
    [-1, 1].forEach(s => rbox(p, w, h * 0.16, d, m.steel(), x, y + s * h * 0.42, z, 0.004)); for (let i = 0; i < n; i++) { const a = x + (i - (n - 1) / 2) * w / n; cyl(p, w / n * 0.42, h * 0.62, M.copper(), a, y, z, null, 20); for (let k = 0; k < 7; k++) torus(p, w / n * 0.425, 0.004, m.epoxy(), a, y + (k - 3) * h * 0.088, z, 'y', 18); }
    [-1, 1].forEach(s => [-1, 1].forEach(q => bolt(p, x + s * w * 0.44, y + q * h * 0.42, z + d / 2 + 0.004, 'z', 0.009)));
  }
  return { m, bolt, corners, boltRing, tube, torus, shedPost, louver, perf, label, warn, handle, hinge, eyebolt, button, selector, gauge, plate3, duct, mcbRow, terminals, wires, pcb, busbar, fan, termination, reactor };
})();
