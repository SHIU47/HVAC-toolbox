// ═══════════════════════════════════════════════════════════════════
// 設備模型：MV 盤、SST、800 VDC 盤、電池/超級電容、變壓器、發電機升壓變壓器
// 每個函式回傳 THREE.Group，局部 +z 為正面；小零件來自 mep_parts.js
// ═══════════════════════════════════════════════════════════════════
const MepEquip = (() => {
  const { M, led, std, box, rbox, cyl, plate, cabinet, canvasTex } = MepKit, K = MepParts, S = POWER, D = S.D, m = K.m;
  const ACC = { A: () => std('accA', 0x0ea5e9, 0.2, 0.4, { emissive: 0x0ea5e9, emissiveIntensity: 0.5 }), B: () => std('accB', 0x22c55e, 0.2, 0.4, { emissive: 0x22c55e, emissiveIntensity: 0.5 }), N: () => std('accN', 0xf59e0b, 0.2, 0.4, { emissive: 0xf59e0b, emissiveIntensity: 0.4 }) };
  const HEX = { A: '#38bdf8', B: '#4ade80', N: '#fbbf24' }, LED = { r: 0xef4444, g: 0x22c55e, y: 0xfbbf24, b: 0x38bdf8 };
  const dot = (g, c, x, y, z, r = 0.006) => { const o = cyl(g, r, 0.006, led(c, LED[c]), x, y, z, 'z', 8); o.castShadow = false; return o; };
  // 指示燈：金屬座 + 燈罩；回傳的燈罩可換色，不參與合併
  const lamps = (g, x, y, z, cols) => cols.map((c, i) => { const o = K.button(g, x + i * 0.06, y, z, led(c, LED[c])); o.userData.dyn = true; return o; });
  const scr = {};
  function screen(g, w, h, x, y, z, lines, color = '#38bdf8') {
    rbox(g, w + 0.04, h + 0.04, 0.016, m.black(), x, y, z + 0.004, 0.004, false);
    const mat = scr[lines + color + w] || (scr[lines + color + w] = new THREE.MeshBasicMaterial({ map: canvasTex(512, Math.round(512 * h / w), (c, W, H) => {
      c.fillStyle = '#03101f'; c.fillRect(0, 0, W, H); c.fillStyle = '#0c2a45'; c.fillRect(0, 0, W, H * 0.24); c.textBaseline = 'middle'; const lh = (H * 0.72) / Math.max(1, lines.length - 1);
      lines.forEach((s, i) => { c.fillStyle = i ? '#e2e8f0' : color; c.font = `bold ${i ? Math.min(52, lh * 0.7) : H * 0.16}px monospace`; c.fillText(s, 20, i ? H * 0.26 + lh * (i - 0.5) : H * 0.125, W - 40); });
    }) }));
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); o.position.set(x, y, z + 0.0125); g.add(o);
  }
  // 三相電纜由盤底上來到終端頭
  const cables = (p, xs, y0, len, z) => xs.forEach((x, i) => { K.termination(p, x, y0, z, len, i); cyl(p, 0.034, 0.03, M.rubber(), x, y0 - 0.01, z, null, 12); });

  // ── 24 kV 級金屬封閉開關盤 (GIS/VCB)，0.74 W × 1.5 D ──────────────
  function mvCubicle({ title, sub, side, kind }) {
    const w = 0.74, h = 2.3, d = 1.5, X3 = [-0.19, 0, 0.19];
    const g = cabinet({ w, h, d, mat: M.shell(), door: 'solid', accent: ACC[side](), vents: false, inner: (p, z, yb) => {
      // 隔室隔板：低壓室 / 斷路器室 / 電纜室
      [0.8, 1.7].forEach(y => rbox(p, w - 0.06, 0.012, 0.3, m.zinc(), 0, yb + y, z + 0.15, 0.002));
      // 低壓室：小型斷路器、端子台、電驛背面
      K.mcbRow(p, 11, -0.12, yb + 2.12, z); K.duct(p, 0.6, 0.035, 0, yb + 2.03, z); K.terminals(p, 36, -0.05, yb + 1.94, z); K.duct(p, 0.6, 0.035, 0, yb + 1.85, z); K.wires(p, -0.12, 1.99 + yb, yb + 1.9, z + 0.04, 18, undefined, 0.02);
      rbox(p, 0.1, 0.09, 0.07, m.black(), 0.25, yb + 2.12, z + 0.035, 0.004, false); K.label(p, 'DC 110V', 0.08, 0.03, 0.25, yb + 2.12, z + 0.0715);
      if (kind !== 'pt') {
        // 真空斷路器手車：操作機構面板 + 三相環氧埋封極柱
        rbox(p, 0.62, 0.3, 0.2, M.shell(), 0, yb + 1.05, z + 0.13, 0.01); rbox(p, 0.64, 0.05, 0.27, m.steel(), 0, yb + 0.875, z + 0.145, 0.005); [-0.25, 0.25].forEach(x => { cyl(p, 0.028, 0.03, m.black(), x, yb + 0.836, z + 0.22, 'x', 14); K.bolt(p, x, yb + 0.875, z + 0.283, 'z', 0.008); });
        const f = z + 0.231; K.button(p, -0.22, yb + 1.12, f, M.green(), 0.016); K.button(p, -0.15, yb + 1.12, f, M.red(), 0.016); K.label(p, 'I     O', 0.13, 0.025, -0.185, yb + 1.165, f + 0.001);
        rbox(p, 0.1, 0.04, 0.006, M.red(), 0.0, yb + 1.12, f, 0.002, false); K.label(p, '閉合 ON', 0.09, 0.03, 0, yb + 1.12, f + 0.004, '#dc2626', '#fff'); K.label(p, '已儲能', 0.09, 0.03, 0, yb + 1.07, f + 0.001, '#facc15', '#111'); K.label(p, '000342', 0.08, 0.026, 0, yb + 1.025, f + 0.001, '#0b0f14', '#e5e7eb'); K.label(p, 'VCB 24kV\n630A 25kA', 0.15, 0.09, 0.19, yb + 1.1, f + 0.001, '#d7dbe0');
        cyl(p, 0.02, 0.02, m.black(), -0.18, yb + 0.98, f, 'z', 6); K.label(p, '搖把孔', 0.08, 0.022, -0.09, yb + 0.98, f + 0.001);
        X3.forEach((x, i) => { K.shedPost(p, x, yb + 1.21, z + 0.13, 0.34, 0.066, m.epoxy(), 'y', 6); cyl(p, 0.05, 0.035, m.epoxy(), x, yb + 1.565, z + 0.13, null, 18); [1.27, 1.5].forEach(y => { cyl(p, 0.022, 0.1, M.copper(), x, yb + y, z + 0.05, 'z', 12); K.torus(p, 0.03, 0.006, m.tin(), x, yb + y, z + 0.012); }); cyl(p, 0.052, 0.012, m.ph(i), x, yb + 1.59, z + 0.13, null, 18); });
        [-0.095, 0.095].forEach(x => rbox(p, 0.006, 0.42, 0.24, m.cream(), x, yb + 1.42, z + 0.13, 0.002, false));      // 相間隔板
      } else {
        X3.forEach((x, i) => { rbox(p, 0.15, 0.28, 0.2, m.epoxy(), x, yb + 1.02, z + 0.12, 0.025); K.shedPost(p, x, yb + 1.16, z + 0.12, 0.13, 0.05); cyl(p, 0.024, 0.24, m.cream(), x, yb + 1.41, z + 0.12, null, 14); [1.29, 1.53].forEach(y => cyl(p, 0.029, 0.04, m.tin(), x, yb + y, z + 0.12, null, 14)); K.label(p, ['R', 'S', 'T'][i] + '\n22.8k/110V', 0.11, 0.07, x, yb + 0.98, z + 0.2215, '#d7dbe0'); });
        rbox(p, 0.62, 0.04, 0.26, m.steel(), 0, yb + 0.855, z + 0.14, 0.005);
      }
      // 電纜室：比流器、接地開關、電纜終端、零相比流器
      X3.forEach((x, i) => { rbox(p, 0.14, 0.15, 0.17, m.epoxy(), x, yb + 0.69, z + 0.1, 0.018); K.label(p, '600/5A', 0.09, 0.03, x, yb + 0.69, z + 0.186, '#d7dbe0'); K.busbar(p, 0.04, 0.13, 0.008, x, yb + 0.575, z + 0.11, { n: 1 }); rbox(p, 0.02, 0.16, 0.012, m.tin(), x + 0.055, yb + 0.56, z + 0.06, 0.002, false); });
      cyl(p, 0.012, 0.6, m.steel(), 0, yb + 0.49, z + 0.05, 'x', 10); cables(p, X3, yb + 0.12, 0.42, z + 0.11); K.torus(p, 0.075, 0.022, m.black(), -0.19, yb + 0.09, z + 0.11, 'y');
      rbox(p, 0.6, 0.03, 0.006, M.copper(), 0, yb + 0.04, z + 0.27, 0.002, false); [-3, -1, 1, 3].forEach(i => K.bolt(p, i * 0.08, yb + 0.04, z + 0.276, 'z', 0.008));
    } });
    const pv = g.door, cx = g.doorW / 2, pw = g.doorW - 0.03, z = 0.0215;
    // 三隔室各自的面板
    [[0.85, 0.52], [0.115, 0.9], [-0.735, 0.74]].forEach(([y, ph]) => { rbox(pv, pw - 0.07, ph, 0.01, M.shell(), cx - 0.025, y, 0.0165, 0.004); });
    K.corners(pv, pw - 0.1, 0.68, cx - 0.025, -0.735, z, 0.009); [-0.1, 0.1].forEach(y => [-1, 1].forEach(s => K.bolt(pv, cx - 0.025 + s * (pw / 2 - 0.05), -0.735 + y * 1.6, z, 'z', 0.009)));
    // 低壓室：保護電驛 + 燈號 + 切換開關 + 試驗端子
    screen(pv, 0.21, 0.12, cx - 0.16, 0.99, z, kind === 'pt' ? ['MOF / PT', '22.8 kV', '60 Hz'] : ['50/51 50N/51N', '22.8 kV', kind === 'tie' ? '25 同步檢定' : '27 59 81']);
    rbox(pv, 0.25, 0.07, 0.014, m.black(), cx - 0.16, 0.88, z + 0.003, 0.003, false); for (let i = 0; i < 5; i++) rbox(pv, 0.022, 0.016, 0.006, m.duct(), cx - 0.24 + i * 0.034, 0.895, z + 0.012, 0.002, false); for (let i = 0; i < 6; i++) dot(pv, i ? 'g' : 'y', cx - 0.245 + i * 0.02, 0.866, z + 0.011, 0.004);
    const [lamp] = lamps(pv, cx + 0.06, 1.0, z, ['r', 'y']); K.selector(pv, cx + 0.07, 0.9, z); K.selector(pv, cx + 0.15, 0.9, z, -0.6); K.gauge(pv, 0.035, cx + 0.23, 0.96, z);
    [0, 1].forEach(i => { rbox(pv, 0.15, 0.045, 0.012, m.black(), cx - 0.2 + i * 0.17, 0.72, z + 0.004, 0.003, false); for (let k = 0; k < 7; k++) K.bolt(pv, cx - 0.26 + i * 0.17 + k * 0.02, 0.72, z + 0.012, 'z', 0.005); }); K.label(pv, 'CT / PT 試驗端子', 0.16, 0.022, cx - 0.115, 0.765, z + 0.001);
    K.label(pv, '遠方   就地', 0.13, 0.02, cx + 0.11, 0.94, z + 0.001);
    // 斷路器室：模擬母線 + 位置指示 + 觀察窗
    const mimic = std('mimic', 0xdc2626, 0.1, 0.6); box(pv, 0.5, 0.014, 0.004, mimic, cx, 0.5, z + 0.002, false); [[0.4, 0.2], [-0.03, 0.28]].forEach(([y, l]) => box(pv, 0.014, l, 0.004, mimic, cx, y, z + 0.002, false));
    rbox(pv, 0.13, 0.17, 0.012, M.white(), cx, 0.205, z + 0.003, 0.004, false); const bar = box(pv, 0.018, 0.1, 0.008, led('r', LED.r), cx, 0.205, z + 0.012, false); bar.userData.dyn = true;
    g.setBreaker = on => { lamp.material = bar.material = on ? led('r', LED.r) : led('g', LED.g); bar.rotation.z = on ? 0 : Math.PI / 2; };      // 紅 = 閉合 (直立)，綠 = 開路 (橫置)
    rbox(pv, 0.2, 0.15, 0.014, m.steel(), cx - 0.2, 0.205, z + 0.003, 0.005, false); box(pv, 0.16, 0.11, 0.004, std('winG', 0x16314a, 0.5, 0.08), cx - 0.2, 0.205, z + 0.011, false); K.corners(pv, 0.18, 0.13, cx - 0.2, 0.205, z + 0.011, 0.005);
    K.button(pv, cx + 0.13, 0.25, z, M.red(), 0.016); K.button(pv, cx + 0.19, 0.25, z, M.green(), 0.016); K.warn(pv, 0.16, cx - 0.2, -0.2, z + 0.001);
    // 電纜室：帶電指示器、接地開關操作孔
    rbox(pv, 0.12, 0.05, 0.014, m.black(), cx - 0.2, -0.45, z + 0.004, 0.004, false); [0, 1, 2].forEach(i => dot(pv, 'r', cx - 0.235 + i * 0.035, -0.45, z + 0.013)); K.label(pv, 'VPIS', 0.06, 0.02, cx - 0.2, -0.495, z + 0.001);
    cyl(pv, 0.022, 0.014, m.steel(), cx + 0.2, -0.45, z + 0.004, 'z', 6); K.label(pv, '接地開關', 0.09, 0.022, cx + 0.2, -0.495, z + 0.001);
    plate(pv, [title, sub], 0.52, cx - 0.025, -0.66, z + 0.001, HEX[side]); [-1, 1].forEach(s => K.handle(pv, g.doorW - 0.045, s * 0.72, 0.0125));
    // 頂部洩壓通道 (前側，避開後方電纜進線)
    rbox(g, w - 0.01, 0.2, 0.36, M.shell(), 0, h + 0.22, 0.44, 0.008); [-0.17, 0.17].forEach(x => { rbox(g, 0.28, 0.012, 0.28, m.zinc(), x, h + 0.326, 0.44, 0.004); [-1, 1].forEach(s => K.bolt(g, x + s * 0.12, h + 0.335, 0.33, null, 0.008)); }); K.label(g, '洩壓通道', 0.2, 0.05, 0, h + 0.22, 0.6215, '#facc15', '#111');
    return g;
  }

  // ── SST 固態變壓器：MV 輸入櫃 / 三相功率模組櫃 / DC 輸出櫃 ───────────
  function sstInput(side) {
    const X3 = [-0.29, 0, 0.29];
    const g = cabinet({ w: 1.0, d: 1.3, mat: M.sst(), door: 'solid', accent: ACC[side](), inner: (p, z, yb) => {
      rbox(p, 0.92, 0.012, 0.26, m.zinc(), 0, yb + 0.92, z + 0.14, 0.002);
      X3.forEach((x, i) => {
        // 進線匯流排 → 負載開關刀片 → 高壓熔絲 → 避雷器
        K.shedPost(p, x, yb + 2.02, z, 0.1, 0.045, m.epoxy(), 'z'); K.busbar(p, 0.05, 0.2, 0.01, x, yb + 2.03, z + 0.11, { n: 1 }); rbox(p, 0.02, 0.24, 0.03, M.copper(), x, yb + 1.83, z + 0.125, 0.003).rotation.x = 0.16; cyl(p, 0.016, 0.06, m.steel(), x, yb + 1.73, z + 0.14, 'x', 10);
        K.shedPost(p, x, yb + 1.7, z, 0.1, 0.045, m.epoxy(), 'z'); K.shedPost(p, x, yb + 1.1, z, 0.1, 0.045, m.epoxy(), 'z');
        cyl(p, 0.034, 0.42, m.cream(), x, yb + 1.4, z + 0.13, null, 18); [1.17, 1.63].forEach(y => { cyl(p, 0.039, 0.07, m.tin(), x, yb + y, z + 0.13, null, 18); rbox(p, 0.05, 0.03, 0.05, M.copper(), x, yb + y, z + 0.1, 0.003, false); }); K.label(p, '100A', 0.045, 0.03, x, yb + 1.4, z + 0.1645);
        K.shedPost(p, x + 0.1, yb + 0.95, z + 0.1, 0.26, 0.034, std('epdm', 0x7c8794, 0.05, 0.6), 'y', 6); K.tube(p, [[x, yb + 1.13, z + 0.13], [x + 0.04, yb + 1.2, z + 0.17], [x + 0.1, yb + 1.21, z + 0.1]], 0.008, M.copper());
        K.busbar(p, 0.04, 0.2, 0.008, x, yb + 1.02, z + 0.1, { sleeve: m.ph(i), n: 1 });
      });
      cyl(p, 0.013, 0.86, m.steel(), 0, yb + 1.73, z + 0.145, 'x', 10);
      K.reactor(p, 0.84, 0.56, 0.2, 0, yb + 0.5, z + 0.15); K.label(p, 'LCL 濾波電抗', 0.26, 0.05, 0, yb + 0.735, z + 0.2515, '#d7dbe0'); rbox(p, 0.9, 0.04, 0.24, m.steel(), 0, yb + 0.16, z + 0.14, 0.004); rbox(p, 0.86, 0.03, 0.006, M.copper(), 0, yb + 0.07, z + 0.25, 0.002, false);
    } });
    const cx = g.doorW / 2, pv = g.door, z = 0.0125; screen(pv, 0.42, 0.26, cx, 0.66, z, ['SST-' + side + ' HMI', '22.8kV AC IN', '800 VDC OUT'], HEX[side]); lamps(pv, cx - 0.18, 0.44, z, ['g', 'y', 'r']);
    K.selector(pv, cx + 0.06, 0.44, z); cyl(pv, 0.04, 0.008, m.orange(), cx + 0.17, 0.44, z + 0.003, 'z', 20); K.button(pv, cx + 0.17, 0.44, z + 0.004, M.red(), 0.024); K.label(pv, '緊急停止', 0.1, 0.025, cx + 0.17, 0.385, z + 0.001, '#facc15', '#111');
    rbox(pv, 0.34, 0.2, 0.012, m.steel(), cx, 0.18, z + 0.004, 0.005, false); box(pv, 0.29, 0.15, 0.004, std('winG', 0x16314a, 0.5, 0.08), cx, 0.18, z + 0.011, false); K.corners(pv, 0.32, 0.18, cx, 0.18, z + 0.011, 0.005);
    plate(pv, ['MV 輸入', '隔離開關 + 熔絲 + 濾波'], 0.66, cx, -0.12, z + 0.002, HEX[side]); K.warn(pv, 0.24, cx, -0.42, z + 0.002, '⚠ 22.8 kV'); return g;
  }
  function sstPhase(side, ph) {
    const n = S.cells.perPhase, cols = 2, rows = Math.ceil(n / cols);
    const g = cabinet({ w: 1.08, d: 1.3, mat: M.sst(), door: 'glass', accent: ACC[side](), roof: 'fan', inner: (p, z, yb) => {
      const mw = 0.42, mh = 1.9 / rows, D0 = 0.24, zf = z + D0;
      // 中央冷卻液分歧管 (藍供 / 紅回)、兩側模組串接銅排
      [[-0.025, m.blue()], [0.025, M.red()]].forEach(([x, c]) => { cyl(p, 0.016, 1.98, c, x, yb + 1.1, z + 0.12, null, 12); [0.12, 2.08].forEach(y => cyl(p, 0.021, 0.03, m.alu(), x, yb + y, z + 0.12, null, 12)); });
      for (let i = 0; i < n; i++) {
        const c = i % cols, s = c ? 1 : -1, x = s * 0.275, y = yb + 0.17 + mh * (Math.floor(i / cols) + 0.5), spare = i === n - 1, bh = mh - 0.035;
        // 絕緣托架
        rbox(p, mw + 0.03, 0.01, D0 + 0.03, m.cream(), x, y - bh / 2 - 0.008, z + D0 / 2, 0.002, false); [-1, 1].forEach(a => K.shedPost(p, x + a * 0.15, y - bh / 2 - 0.024, z + 0.2, 0.014, 0.014, m.epoxy(), 'y', 1));
        rbox(p, mw, bh, D0, M.shell(), x, y, z + D0 / 2, 0.006); rbox(p, mw - 0.012, bh - 0.012, 0.008, m.zinc(), x, y, zf + 0.002, 0.003, false); K.corners(p, mw - 0.035, bh - 0.035, x, y, zf + 0.007, 0.006);
        K.perf(p, 0.15, bh * 0.6, x - 0.1, y, zf + 0.0075); [-1, 1].forEach(a => { rbox(p, 0.012, bh * 0.5, 0.03, m.black(), x + a * (mw / 2 - 0.03), y, zf + 0.02, 0.003, false); });
        dot(p, spare ? 'b' : 'g', x + 0.03, y + bh * 0.26, zf + 0.008); dot(p, 'y', x + 0.055, y + bh * 0.26, zf + 0.008); K.label(p, `${ph}${String(i + 1).padStart(2, '0')}${spare ? ' 備援' : ''}`, 0.085, 0.026, x + 0.115, y + bh * 0.26, zf + 0.0075, spare ? '#0ea5e9' : '#0b1220', '#f8fafc');
        // 光纖驅動、液冷快接頭 + 軟管
        [0, 1].forEach(k => { rbox(p, 0.014, 0.014, 0.014, k ? m.black() : m.blue(), x + 0.03 + k * 0.022, y - bh * 0.02, zf + 0.012, 0.002, false); });
        K.tube(p, [[x + 0.03, y - bh * 0.02, zf + 0.018], [x + 0.03, y - bh * 0.2, zf + 0.04], [x + s * 0.2, y - bh * 0.42, zf + 0.03], [s * 0.505, y - bh * 0.45, zf]], 0.0025, m.orange(), 8, 5);
        [[-0.025, m.blue(), -0.12], [0.025, M.red(), -0.3]].forEach(([mx, c, dy], k) => { const qx = x + 0.1 + k * 0.045, qy = y + bh * dy; cyl(p, 0.012, 0.026, m.alu(), qx, qy, zf + 0.016, 'z', 10); K.tube(p, [[qx, qy, zf + 0.024], [qx - s * 0.03, qy - 0.012, zf + 0.05], [mx + s * 0.05, qy - 0.02, zf + 0.03], [mx, qy, z + 0.13]], 0.0065, c, 10, 6); });
      }
      [-1, 1].forEach(s => { K.duct(p, 0.03, 1.95, s * 0.505, yb + 1.1, z + 0.17); });
      // 上下模組串接銅排
      [-1, 1].forEach(s => { for (let r = 0; r < rows - 1; r++) K.busbar(p, 0.022, 0.09, 0.006, s * 0.42, yb + 0.17 + mh * (r + 1), z + D0 + 0.014, { n: 1 }); });
    } });
    plate(g, [`${ph} 相 · ${n} 級串聯`, `AFE + 高頻隔離 DC/DC (N+1)`], 0.86, 0, 2.44, 0.6, HEX[side]);
    K.warn(g.door, 0.14, g.doorW / 2, 1.0, 0.016, '⚠ 22.8 kV'); return g;
  }
  function sstOutput(side) {
    const g = cabinet({ w: 0.9, d: 1.3, mat: M.sst(), door: 'solid', accent: ACC[side](), inner: (p, z, yb) => {
      [[-0.2, M.red()], [0.2, M.white()]].forEach(([x, c]) => {
        [0.75, 1.35, 1.95].forEach(y => K.shedPost(p, x, yb + y, z, 0.1, 0.035, m.epoxy(), 'z', 3)); K.busbar(p, 0.08, 0.62, 0.014, x, yb + 1.85, z + 0.115, { sleeve: c }); K.busbar(p, 0.08, 0.5, 0.014, x, yb + 0.85, z + 0.115, { sleeve: c });
        rbox(p, 0.1, 0.3, 0.13, m.cream(), x, yb + 1.32, z + 0.16, 0.012); [1.14, 1.5].forEach(y => rbox(p, 0.07, 0.07, 0.03, m.tin(), x, yb + y, z + 0.14, 0.004, false)); K.label(p, 'aR 2500A\n1000VDC', 0.085, 0.07, x, yb + 1.32, z + 0.2265, '#d7dbe0');      // 直流快速熔絲
        K.torus(p, 0.062, 0.02, m.black(), x, yb + 0.95, z + 0.12, 'y'); rbox(p, 0.05, 0.04, 0.04, M.green(), x + 0.08, yb + 0.95, z + 0.12, 0.004, false);
      });
      K.pcb(p, 0.2, 0.26, 0, yb + 1.8, z); K.wires(p, 0, yb + 1.68, yb + 1.45, z + 0.02, 10); K.mcbRow(p, 7, 0, yb + 1.4, z);
      // 直流鏈電容組
      rbox(p, 0.78, 0.03, 0.26, m.steel(), 0, yb + 0.14, z + 0.15, 0.004); for (let i = 0; i < 6; i++) for (let k = 0; k < 2; k++) { const x = -0.32 + i * 0.128; cyl(p, 0.053, 0.2, m.alu(), x, yb + 0.26, z + 0.08 + k * 0.125, null, 18); cyl(p, 0.054, 0.02, m.black(), x, yb + 0.37, z + 0.08 + k * 0.125, null, 18); K.bolt(p, x, yb + 0.388, z + 0.08 + k * 0.125, null, 0.012, M.copper()); } [0.08, 0.205].forEach((dz, i) => rbox(p, 0.72, 0.006, 0.03, i ? M.white() : M.red(), 0, yb + 0.4, z + dz, 0.002, false));
    } });
    const cx = g.doorW / 2, z = 0.0125; plate(g.door, ['DC 輸出', `800 VDC · ${D.busA} A`], 0.62, cx, 0.3, z + 0.002, HEX[side]); lamps(g.door, cx - 0.06, 0.55, z, ['g', 'b', 'r']); screen(g.door, 0.26, 0.15, cx, 0.74, z, ['DC LINK', '800 VDC', '±400 V'], HEX[side]);
    cyl(g.door, 0.06, 0.008, m.orange(), cx, -0.02, z + 0.003, 'z', 24); K.button(g.door, cx, -0.02, z + 0.004, M.red(), 0.034); K.label(g.door, '緊急停止 EPO', 0.18, 0.035, cx, -0.12, z + 0.002, '#facc15', '#111'); K.warn(g.door, 0.24, cx, -0.34, z + 0.002, '⚠ 800 VDC');
    return g;
  }

  // ── 800 VDC 直流配電盤 ──────────────────────────────────────────
  function dcCubicle({ title, sub, side, w = 0.8, kind }) {
    const g = cabinet({ w, d: 1.0, mat: M.shell(), door: 'solid', accent: ACC[side](), inner: (p, z, yb) => {
      const bw = kind === 'main' ? 0.56 : 0.42, px = bw * 0.27;
      // L+ / L− 水平母線 (絕緣套管 + 支持礙子)
      [[2.02, M.red(), 0.09], [1.86, M.white(), 0.15]].forEach(([y, c, dz]) => { [-1, 1].forEach(s => K.shedPost(p, s * (w / 2 - 0.12), yb + y, z, dz - 0.008, 0.028, m.epoxy(), 'z', 3)); K.busbar(p, w - 0.08, 0.06, 0.012, 0, yb + y, z + dz, { sleeve: c }); });
      if (kind === 'imd') {
        // 絕緣監測：IMD 主機、中點接地電阻、端子台
        K.mcbRow(p, 10, -0.16, yb + 1.62, z); rbox(p, 0.2, 0.2, 0.09, m.duct(), 0.18, yb + 1.6, z + 0.045, 0.006); screen(p, 0.13, 0.07, 0.18, yb + 1.63, z + 0.088, ['IMD', '> 100k']); K.duct(p, w - 0.1, 0.04, 0, yb + 1.45, z);
        for (let i = 0; i < 4; i++) { const y = yb + 1.3 - i * 0.09; cyl(p, 0.026, 0.5, M.green(), 0, y, z + 0.09, 'x', 16); for (let k = 0; k < 12; k++) K.torus(p, 0.027, 0.003, m.steel(), -0.2 + k * 0.036, y, z + 0.09, 'x', 14); [-1, 1].forEach(s => rbox(p, 0.02, 0.07, 0.09, m.zinc(), s * 0.265, y, z + 0.05, 0.003, false)); } K.label(p, '中點高阻接地', 0.2, 0.035, 0, yb + 0.93, z + 0.002);
        K.duct(p, w - 0.1, 0.04, 0, yb + 0.82, z); K.terminals(p, 44, 0, yb + 0.72, z); K.wires(p, 0, yb + 0.7, yb + 0.45, z + 0.03, 22, undefined, 0.022); K.pcb(p, 0.24, 0.16, -0.16, yb + 0.35, z); K.pcb(p, 0.24, 0.16, 0.16, yb + 0.35, z);
      } else {
        // 隔離開關刀片 → 固態斷路器模組 → 電流感測 → 出線
        [-1, 1].forEach((s, i) => { K.busbar(p, 0.05, i ? 0.14 : 0.3, 0.01, s * px, yb + (i ? 1.77 : 1.85), z + (i ? 0.162 : 0.105), { n: 1 }); });
        rbox(p, bw, 0.42, 0.2, m.black(), 0, yb + 1.44, z + 0.11, 0.012); rbox(p, bw - 0.04, 0.36, 0.01, m.steel(), 0, yb + 1.44, z + 0.212, 0.004, false); K.corners(p, bw - 0.07, 0.33, 0, yb + 1.44, z + 0.219, 0.007);
        screen(p, 0.15, 0.08, -bw * 0.2, yb + 1.52, z + 0.217, ['SSCB', 'CLOSED']); [0, 1, 2].forEach(i => dot(p, 'gyr'[i], bw * 0.12 + i * 0.03, yb + 1.55, z + 0.22)); K.label(p, `SiC SSCB\n${kind === 'main' ? 2500 : 1600} A < 10 µs`, 0.17, 0.07, bw * 0.17, yb + 1.46, z + 0.2175, '#d7dbe0'); [[-0.17, m.blue()], [-0.06, M.red()]].forEach(([x, c]) => { cyl(p, 0.013, 0.03, m.alu(), x, yb + 1.34, z + 0.23, 'z', 10); K.tube(p, [[x, yb + 1.34, z + 0.24], [x - 0.02, yb + 1.28, z + 0.29], [-w / 2 + 0.1, yb + 1.1, z + 0.22], [-w / 2 + 0.07 + (x + 0.17) * 0.3, yb + 0.1, z + 0.1]], 0.009, c, 18); });
        // 散熱器 (鰭片)、突波吸收 MOV、預充電阻
        rbox(p, bw, 0.02, 0.18, m.alu(), 0, yb + 1.2, z + 0.1, 0.003); for (let i = 0; i < 24; i++) box(p, 0.005, 0.12, 0.17, m.alu(), -bw / 2 + 0.012 + i * (bw - 0.024) / 23, yb + 1.13, z + 0.1, false);
        [0, 1, 2].forEach(i => cyl(p, 0.034, 0.018, m.blue(), 0.05 + i * 0.048 - 0.1, yb + 0.98, z + 0.03, 'z', 18)); cyl(p, 0.018, 0.16, M.green(), bw * 0.3, yb + 0.98, z + 0.04, 'x', 12);
        [[-px, M.red()], [px, M.white()]].forEach(([x, c], i) => { K.busbar(p, 0.06, 0.5, 0.012, x, yb + 0.72, z + 0.14, { sleeve: c }); K.shedPost(p, x, yb + 0.58, z, 0.13, 0.028, m.epoxy(), 'z', 4); rbox(p, 0.12, 0.11, 0.06, m.black(), x, yb + 0.78, z + 0.14, 0.008); K.label(p, 'HALL', 0.05, 0.022, x, yb + 0.78, z + 0.171); [-0.022, 0.022].forEach(o => K.tube(p, [[x + o, yb + 0.5, z + 0.155], [x + o, yb + 0.3, z + 0.17], [x + o * 1.4, yb, z + 0.14]], 0.016, i ? m.black() : m.orange(), 8)); });
        K.pcb(p, 0.12, 0.2, 0, yb + 0.72, z); K.duct(p, 0.04, 1.5, w / 2 - 0.07, yb + 1.0, z);
      }
      K.busbar(p, w - 0.12, 0.035, 0.008, 0, yb + 0.1, z + 0.05); for (let i = 0; i < 7; i++) K.bolt(p, -0.18 + i * 0.06, yb + 0.1, z + 0.056, 'z', 0.007); K.label(p, 'PE', 0.05, 0.03, -w / 2 + 0.1, yb + 0.15, z + 0.004, '#22c55e', '#facc15');
    } });
    const cx = g.doorW / 2, pv = g.door, z = 0.0125;
    screen(pv, 0.28, 0.17, cx, 0.74, z, kind === 'imd' ? ['IMD', 'R> 100 kΩ', '±400 V'] : ['800 VDC', kind === 'main' ? `${D.busA} A` : 'SSCB']); [-1, 0, 1].forEach(i => rbox(pv, 0.03, 0.018, 0.006, m.duct(), cx + i * 0.045, 0.632, z + 0.003, 0.002, false));
    const [lamp] = lamps(pv, cx - 0.06, 0.55, z, ['r', 'y', 'b']); [[-0.06, '狀態'], [0, '故障'], [0.06, '電源']].forEach(([x, t]) => K.label(pv, t, 0.045, 0.018, cx + x, 0.518, z + 0.001));
    // 旋轉操作把手 (直立 = ON)
    rbox(pv, 0.16, 0.16, 0.01, std('hdlY', 0xf5c518, 0.1, 0.5), cx, 0.26, z + 0.004, 0.004, false); K.label(pv, 'I  ON', 0.06, 0.022, cx, 0.325, z + 0.0095, '#f5c518', '#111'); K.label(pv, 'OFF', 0.034, 0.02, cx + 0.06, 0.26, z + 0.0095, '#f5c518', '#111'); cyl(pv, 0.036, 0.024, m.black(), cx, 0.26, z + 0.018, 'z', 24);
    const knob = rbox(pv, 0.022, 0.1, 0.03, M.red(), cx, 0.26, z + 0.042, 0.005, false); knob.userData.dyn = true;
    g.setBreaker = on => { lamp.material = on ? led('r', LED.r) : led('g', LED.g); knob.rotation.z = on ? 0 : -Math.PI / 2; };
    plate(pv, [title, sub], w * 0.76, cx, -0.28, z + 0.002, HEX[side]); K.label(pv, '⚠ 800 VDC\n電弧危險 ARC FLASH', 0.28, 0.12, cx, 0.02, z + 0.002, '#facc15', '#111');
    return g;
  }

  function battery(side, i) {
    const g = cabinet({ w: 0.72, d: 1.0, mat: M.dark(), doorMat: M.sst(), door: 'glass', accent: ACC[side](), inner: (p, z, yb) => {
      const D0 = 0.22, f = z + D0; [-1, 1].forEach(s => { rbox(p, 0.024, 2.08, 0.03, m.zinc(), s * 0.327, yb + 1.1, f - 0.02, 0.003); });      // 機架立柱
      // 主控盒 BCU：斷路器、預充、通訊
      rbox(p, 0.6, 0.12, D0, m.black(), 0, yb + 2.03, z + D0 / 2, 0.005); screen(p, 0.13, 0.06, -0.19, yb + 2.03, f - 0.002, ['BCU', 'RUN'], '#c4b5fd'); rbox(p, 0.07, 0.07, 0.02, m.cream(), -0.03, yb + 2.03, f + 0.01, 0.003, false); rbox(p, 0.02, 0.03, 0.02, m.black(), -0.03, yb + 2.03, f + 0.028, 0.002, false); [0, 1, 2].forEach(k => dot(p, 'gyb'[k], 0.05 + k * 0.022, yb + 2.05, f + 0.002)); [0, 1].forEach(k => cyl(p, 0.014, 0.03, k ? m.black() : m.orange(), 0.17 + k * 0.05, yb + 2.03, f + 0.012, 'z', 12));
      for (let r = 0; r < 10; r++) {
        const y = yb + 0.42 + r * 0.158; [-1, 1].forEach(s => box(p, 0.03, 0.006, D0, m.zinc(), s * 0.3, y - 0.074, z + D0 / 2, false));
        rbox(p, 0.6, 0.14, D0 - 0.01, M.core(), 0, y, z + D0 / 2, 0.005); rbox(p, 0.59, 0.13, 0.006, m.black(), 0, y, f - 0.004, 0.003, false); K.corners(p, 0.565, 0.1, 0, y, f, 0.006);
        [-1, 1].forEach(s => { const hx = s * 0.13; [-1, 1].forEach(q => rbox(p, 0.012, 0.012, 0.03, m.alu(), hx + q * 0.035, y - 0.034, f + 0.014, 0.002, false)); rbox(p, 0.085, 0.012, 0.01, m.alu(), hx, y - 0.034, f + 0.03, 0.003, false); });
        K.perf(p, 0.2, 0.05, 0, y + 0.028, f + 0.0005); K.label(p, `LFP M${String(10 - r).padStart(2, '0')}`, 0.075, 0.022, 0.155, y + 0.034, f + 0.001, '#1e293b', '#e2e8f0'); dot(p, 'g', 0.21, y + 0.034, f + 0.001, 0.004); rbox(p, 0.022, 0.014, 0.008, m.cream(), 0.24, y + 0.034, f + 0.002, 0.002, false);
        // 正負極快插 + 橘色直流跳線 (與上一層串接)
        [[-0.255, m.orange()], [-0.205, m.black()]].forEach(([x, c]) => { cyl(p, 0.014, 0.022, c, x, y + 0.02, f + 0.008, 'z', 12); cyl(p, 0.009, 0.02, m.alu(), x, y + 0.02, f + 0.024, 'z', 8); });
        if (r < 9) K.tube(p, [[-0.205, y + 0.02, f + 0.03], [-0.215, y + 0.06, f + 0.058], [-0.245, y + 0.12, f + 0.058], [-0.255, y + 0.178, f + 0.03]], 0.0075, m.orange(), 10, 7);
        if (r < 9) K.tube(p, [[0.24, y + 0.034, f + 0.004], [0.262, y + 0.11, f + 0.022], [0.24, y + 0.19, f + 0.004]], 0.0025, m.blue(), 6, 5);
      }
      // 雙向 DC/DC：散熱網、雙風扇、端子
      rbox(p, 0.6, 0.27, D0, M.bus(), 0, yb + 0.17, z + D0 / 2, 0.006); [-0.21, -0.07].forEach(x => K.fan(p, 0.055, x, yb + 0.19, f - 0.008, { depth: 0.03 })); screen(p, 0.17, 0.085, 0.13, yb + 0.22, f - 0.002, ['BMS', `${D.batCabKWh} kWh`]); K.label(p, 'DC/DC 250 kW', 0.17, 0.03, 0.13, yb + 0.13, f + 0.001, '#d7dbe0'); [0, 1].forEach(k => cyl(p, 0.015, 0.03, k ? m.black() : m.orange(), 0.1 + k * 0.06, yb + 0.08, f + 0.012, 'z', 12));
      cyl(p, 0.022, 0.2, M.red(), 0.2, yb + 2.135, z + 0.12, 'x', 14); cyl(p, 0.03, 0.025, M.white(), -0.2, yb + 2.15, z + 0.13, null, 16);      // 氣溶膠滅火罐、氣體偵測器
    } });
    plate(g, [`BAT-${side}${i}`, `${D.batCabKW} kW / ${D.batCabKWh} kWh`], 0.5, 0, 2.43, 0.4, '#c4b5fd'); return g;
  }
  function supercap(side) {
    const g = cabinet({ w: 0.9, d: 1.0, mat: M.dark(), doorMat: M.sst(), door: 'glass', accent: ACC[side](), inner: (p, z, yb) => {
      for (let r = 0; r < 7; r++) {
        const y = yb + 0.66 + r * 0.215; rbox(p, 0.84, 0.012, 0.25, m.zinc(), 0, y - 0.098, z + 0.13, 0.002);
        for (let c = 0; c < 6; c++) { const x = -0.34 + c * 0.136; cyl(p, 0.054, 0.15, m.alu(), x, y - 0.014, z + 0.17, null, 22); cyl(p, 0.055, 0.07, std('capS', 0x1f4fa3, 0.1, 0.45), x, y - 0.02, z + 0.17, null, 22); cyl(p, 0.05, 0.008, m.black(), x, y + 0.064, z + 0.17, null, 20); cyl(p, 0.013, 0.02, m.tin(), x, y + 0.076, z + 0.17, null, 10); K.label(p, '3000F', 0.05, 0.02, x, y - 0.02, z + 0.2255, '#1f4fa3', '#f8fafc'); }
        for (let c = 0; c < 5; c++) rbox(p, 0.15, 0.006, 0.028, M.copper(), -0.272 + c * 0.136, y + 0.084, z + 0.17, 0.002, false); K.label(p, `CAP ${r + 1}`, 0.06, 0.022, -0.38, y - 0.098 + 0.02, z + 0.2565, '#0b1220', '#f0abfc');
      }
      rbox(p, 0.8, 0.42, 0.24, M.bus(), 0, yb + 0.27, z + 0.12, 0.008); K.perf(p, 0.3, 0.3, -0.2, yb + 0.27, z + 0.2415); [0.09, 0.27].forEach(x => K.fan(p, 0.07, x, yb + 0.2, z + 0.232, { depth: 0.03 })); screen(p, 0.2, 0.09, 0.18, yb + 0.39, z + 0.238, ['CAP DC/DC', `${D.capKW} kW`], '#f0abfc');
    } });
    plate(g, [`CAP-${side} 超級電容`, `${D.capKW} kW × ${D.capSec} s`], 0.62, 0, 2.43, 0.4, '#f0abfc'); return g;
  }

  // ── 輔助變壓器 (模鑄乾式) 與低壓盤 ────────────────────────────────
  function auxTx(side) {
    const g = new THREE.Group(), w = 1.6, h = 1.9, d = 1.1, X3 = [-0.46, 0, 0.46];
    rbox(g, w, 0.1, d, M.base(), 0, 0.05, 0); rbox(g, w, 0.04, d, M.shell(), 0, h, 0); K.perf(g, 0.8, 0.5, 0, h + 0.021, 0).rotation.x = -Math.PI / 2; [-1, 1].forEach(a => [-1, 1].forEach(b => { rbox(g, 0.05, h, 0.05, M.shell(), a * (w / 2 - 0.025), h / 2, b * (d / 2 - 0.025), 0.005); K.eyebolt(g, a * (w / 2 - 0.08), h + 0.02, b * (d / 2 - 0.08)); }));
    rbox(g, w - 0.09, h - 0.1, 0.02, M.shell(), 0, h / 2, -d / 2 + 0.02); K.louver(g, 0.9, 0.24, 0, 0.32, -d / 2 + 0.008, { rotY: Math.PI }); [-1, 1].forEach(s => { rbox(g, 0.015, 0.42, d - 0.1, M.shell(), s * (w / 2 - 0.02), 0.33, 0, 0.004); K.louver(g, 0.7, 0.24, s * (w / 2 - 0.012), 0.33, 0, { rotY: s * Math.PI / 2 }); });
    const gl = box(g, w - 0.1, h - 0.4, 0.01, M.glass(), 0, h / 2 + 0.13, d / 2 - 0.02, false); gl.castShadow = false; rbox(g, w - 0.1, 0.17, 0.02, M.shell(), 0, 0.19, d / 2 - 0.02, 0.004); K.louver(g, 0.9, 0.09, 0, 0.19, d / 2 - 0.01);
    // 鐵心 (疊片) + 夾件 + 拉桿
    [0.36, 1.5].forEach(y => { for (let i = 0; i < 5; i++) box(g, 1.3, 0.16 - Math.abs(i - 2) * 0.02, 0.036, i % 2 ? m.steel() : M.core(), 0, y, (i - 2) * 0.036); [-1, 1].forEach(s => { rbox(g, 1.42, 0.1, 0.03, m.blue(), 0, y, s * 0.115, 0.005); [-0.6, -0.23, 0.23, 0.6].forEach(x => K.bolt(g, x, y, s * 0.134, 'z', 0.014)); }); });
    [-1, 1].forEach(s => rbox(g, 1.2, 0.07, 0.07, m.steel(), 0, 0.17, s * 0.2, 0.005));
    X3.forEach((x, i) => {
      cyl(g, 0.09, 1.04, M.core(), x, 0.93, 0, null, 20); cyl(g, 0.125, 0.96, M.copper(), x, 0.93, 0, null, 28);       // 低壓箔繞
      const pr = [[0.15, 0], [0.205, 0], [0.215, 0.012], [0.215, 0.848], [0.205, 0.86], [0.15, 0.86], [0.15, 0]].map(q => new THREE.Vector2(...q)); MepKit.add(g, new THREE.LatheGeometry(pr, 36), std('resinD', 0x9b2c2c, 0.1, 0.38, { side: THREE.DoubleSide }), x, 0.5, 0);
      [0.62, 0.78, 1.08, 1.24].forEach(y => K.torus(g, 0.2155, 0.0035, m.epoxy(), x, y, 0, 'y', 36)); [0.47, 1.39].forEach(y => [0.7, 2.44, 3.84, 5.58].forEach(a => rbox(g, 0.06, 0.06, 0.05, m.cream(), x + Math.cos(a) * 0.17, y, Math.sin(a) * 0.17, 0.005, false)));      // 支撐墊塊
      // 分接頭面板與連接片
      rbox(g, 0.1, 0.24, 0.03, m.epoxy(), x, 0.93, 0.215, 0.008); for (let k = 0; k < 5; k++) [-0.028, 0.028].forEach(o => K.bolt(g, x + o, 0.84 + k * 0.045, 0.233, 'z', 0.007, m.tin())); rbox(g, 0.07, 0.012, 0.006, M.copper(), x, 0.93, 0.24, 0.002, false);
      [0.58, 1.29].forEach(y => { cyl(g, 0.025, 0.05, m.epoxy(), x, y, 0.23, 'z', 14); K.bolt(g, x, y, 0.262, 'z', 0.012, m.tin()); });
      if (i < 2) K.tube(g, [[x, 1.29, 0.265], [x + 0.12, 1.18, 0.29], [x + 0.34, 0.69, 0.29], [x + 0.46, 0.58, 0.265]], 0.01, M.copper(), 14);      // Δ 接線
      K.busbar(g, 0.05, 0.3, 0.012, x, 1.62, -0.2, { n: 1 }); cyl(g, 0.012, 0.2, m.ph(i), x, 1.7, 0.2, null, 10); rbox(g, 0.012, 0.03, 0.2, M.copper(), x, 1.45, -0.12, 0.002, false);
    });
    K.busbar(g, 1.2, 0.05, 0.012, 0, 1.7, -0.24); [-1, 1].forEach(s => { cyl(g, 0.05, 1.2, m.alu(), 0, 0.42, s * 0.29, 'x', 16); rbox(g, 0.1, 0.12, 0.12, m.black(), 0.66, 0.42, s * 0.29, 0.008); for (let k = 0; k < 16; k++) box(g, 0.035, 0.006, 0.04, m.hole(), -0.52 + k * 0.066, 0.468, s * 0.29, false); });      // 橫流冷卻風扇
    // 溫控器
    rbox(g, 0.2, 0.26, 0.05, m.duct(), 0.6, 1.2, d / 2 + 0.01, 0.008); screen(g, 0.12, 0.06, 0.6, 1.26, d / 2 + 0.034, ['TEMP', '68 °C'], '#4ade80'); [0, 1, 2].forEach(i => dot(g, 'gyr'[i], 0.565 + i * 0.035, 1.17, d / 2 + 0.037));
    plate(g, [`TR-X${side}`, `${D.auxKVA} kVA 22.8kV/380V`], 0.8, -0.2, 1.72, d / 2 + 0.005, HEX[side]); K.warn(g, 0.2, -0.6, 1.2, d / 2 - 0.012);
    g.size = { w, h, d }; return g;
  }
  function acPanel(side) {
    const g = cabinet({ w: 0.9, h: 1.9, d: 0.6, rec: 0.25, mat: M.shell(), door: 'solid', accent: ACC[side](), inner: (p, z, yb) => {
      // 三相母線、主斷路器、分路 MCCB、線槽
      const mccb = (x, y, w, h, t) => { rbox(p, w, h, 0.09, m.black(), x, y, z + 0.05, 0.006); rbox(p, w - 0.012, h * 0.42, 0.012, m.steel(), x, y, z + 0.098, 0.003, false); rbox(p, w * 0.2, h * 0.14, 0.03, M.white(), x, y + h * 0.05, z + 0.112, 0.003, false); K.label(p, t, w * 0.62, h * 0.12, x, y - h * 0.13, z + 0.1045, '#d7dbe0'); [-1, 1].forEach(s => [-1, 0, 1].forEach(k => { box(p, w * 0.22, h * 0.1, 0.012, M.copper(), x + k * w * 0.3, y + s * h * 0.45, z + 0.092, false); K.bolt(p, x + k * w * 0.3, y + s * h * 0.45, z + 0.1, 'z', 0.006, m.tin()); })); };
      [0, 1, 2].forEach(i => K.busbar(p, 0.8, 0.028, 0.01, 0, yb + 1.8 - i * 0.045, z + 0.05, { sleeve: m.ph(i), n: 1 })); mccb(-0.18, yb + 1.45, 0.3, 0.34, '800A'); rbox(p, 0.24, 0.3, 0.08, m.duct(), 0.2, yb + 1.45, z + 0.04, 0.006); screen(p, 0.16, 0.1, 0.2, yb + 1.51, z + 0.078, ['METER', '380 V', '60 Hz']); [0, 1, 2].forEach(i => K.torus(p, 0.036, 0.013, m.black(), -0.27 + i * 0.09, yb + 1.215, z + 0.05, 'y'));
      [1.12, 0.77, 0.42].forEach(y => K.duct(p, 0.82, 0.045, 0, yb + y, z));
      [0.945, 0.595].forEach((y, r) => [-0.3, -0.1, 0.1, 0.3].forEach((x, c) => { mccb(x, yb + y, 0.15, 0.22, ['CH', 'CWP', 'CDU', 'AHU', 'CH', 'LTG', 'FAN', 'SP'][r * 4 + c]); K.wires(p, x, yb + y - 0.11, yb + y - 0.165, z + 0.08, 3, [0xdc2626, 0xf5b301, 0x2563eb], 0.045); }));
      K.mcbRow(p, 18, -0.18, yb + 0.31, z); K.terminals(p, 26, 0.23, yb + 0.31, z); K.busbar(p, 0.76, 0.03, 0.008, 0, yb + 0.12, z + 0.03); for (let i = 0; i < 9; i++) K.tube(p, [[-0.32 + i * 0.08, yb + 0.12, z + 0.04], [-0.32 + i * 0.08, yb + 0.06, z + 0.06], [-0.32 + i * 0.08, yb + 0.01, z + 0.05]], 0.006, M.green(), 5, 6);
    } });
    const cx = g.doorW / 2, z = 0.0125, pv = g.door; plate(pv, [`MCC-${side}`, '380 VAC 輔機/冰機'], 0.6, cx, 0.2, z + 0.002, HEX[side]); lamps(pv, cx - 0.06, 0.45, z, ['r', 'y', 'b']); [-0.2, 0, 0.2].forEach((x, i) => { K.gauge(pv, 0.05, cx + x, 0.66, z); K.label(pv, ['V', 'A', 'kW'][i], 0.03, 0.025, cx + x, 0.585, z + 0.001); }); K.selector(pv, cx - 0.14, 0.45, z); K.selector(pv, cx + 0.14, 0.45, z, -0.6); K.warn(pv, 0.2, cx, -0.12, z + 0.002, '⚠ 380 VAC');
    return g;
  }
  // 發電機升壓變壓器 (戶外油浸式)
  function stepUp(k) {
    const g = new THREE.Group(), tank = std('txTank', 0x5b6f62, 0.35, 0.48), fin = std('txFin', 0x51645a, 0.35, 0.5);
    rbox(g, 2.2, 0.15, 1.9, std('conc', 0x6b7280, 0, 0.95), 0, 0.075, 0, 0.02); [-0.4, 0.4].forEach(z => rbox(g, 1.5, 0.1, 0.1, m.steel(), 0, 0.2, z * 0.7, 0.01));
    rbox(g, 1.3, 1.2, 0.8, tank, 0, 0.85, 0, 0.02); rbox(g, 1.42, 0.035, 0.92, tank, 0, 1.45, 0, 0.006); rbox(g, 1.42, 0.03, 0.92, fin, 0, 1.485, 0, 0.006); for (let i = 0; i < 11; i++) [-1, 1].forEach(s => K.bolt(g, -0.65 + i * 0.13, 1.508, s * 0.43, null, 0.012)); for (let i = 0; i < 6; i++) [-1, 1].forEach(s => K.bolt(g, s * 0.68, 1.508, -0.33 + i * 0.13, null, 0.012));
    // 波紋散熱片 + 上下集油管
    [-1, 1].forEach(s => { for (let i = 0; i < 19; i++) rbox(g, 0.014, 0.9, 0.24, fin, -0.54 + i * 0.06, 0.85, s * 0.53, 0.005); [0.5, 1.2].forEach(y => cyl(g, 0.012, 1.1, m.steel(), 0, y, s * 0.655, 'x', 8)); });
    // 高壓套管 (傘裙) + 低壓套管
    [-0.38, 0, 0.38].forEach((x, i) => { cyl(g, 0.075, 0.04, m.steel(), x, 1.515, 0.2, null, 18); K.boltRing(g, x, 1.54, 0.2, 0.062, 6, 'y', 0.008); K.shedPost(g, x, 1.53, 0.2, 0.38, 0.065, m.epoxy(), 'y', 7); cyl(g, 0.014, 0.1, M.copper(), x, 1.95, 0.2, null, 10); rbox(g, 0.05, 0.05, 0.012, m.tin(), x, 1.98, 0.2, 0.003, false); cyl(g, 0.03, 0.01, m.ph(i), x, 1.545, 0.2, null, 14); });
    rbox(g, 0.32, 0.5, 0.66, tank, 0.78, 1.08, 0, 0.015); rbox(g, 0.012, 0.44, 0.6, fin, 0.944, 1.08, 0, 0.004); [-1, 1].forEach(a => [-1, 0, 1].forEach(b => K.bolt(g, 0.953, 1.08 + a * 0.19, b * 0.26, 'x', 0.011))); [-0.21, -0.07, 0.07, 0.21].forEach(z => K.tube(g, [[0.8, 0.84, z], [0.8, 0.5, z], [0.86, 0.15, z]], 0.028, M.rubber(), 8));
    // 儲油櫃、油位計、瓦斯電驛、呼吸器
    cyl(g, 0.15, 1.0, tank, 0, 1.84, -0.28, 'x', 28); [-1, 1].forEach(s => { cyl(g, 0.17, 0.02, tank, s * 0.5, 1.84, -0.28, 'x', 28); K.boltRing(g, s * 0.514, 1.84, -0.28, 0.152, 10, 'x', 0.009); rbox(g, 0.05, 0.2, 0.2, fin, s * 0.3, 1.6, -0.28, 0.005); }); K.gauge(g, 0.055, -0.515, 1.84, -0.28, '-x');
    K.tube(g, [[0.12, 1.72, -0.28], [0.12, 1.62, -0.2], [0.12, 1.5, -0.1]], 0.024, tank); rbox(g, 0.1, 0.09, 0.09, m.alu(), 0.12, 1.63, -0.2, 0.01); K.tube(g, [[-0.42, 1.72, -0.34], [-0.62, 1.6, -0.46], [-0.7, 1.2, -0.44]], 0.012, m.steel()); cyl(g, 0.045, 0.2, std('silica', 0x2f6fd6, 0.05, 0.4), -0.7, 1.08, -0.44, null, 16); [0.97, 1.19].forEach(y => cyl(g, 0.052, 0.025, m.alu(), -0.7, y, -0.44, null, 16));
    // 溫度計、洩壓閥、分接頭、排油閥、吊耳、接地
    [0, 0.14].forEach(z => K.gauge(g, 0.05, -0.652, 1.22, z, '-x')); cyl(g, 0.06, 0.07, m.orange(), 0.45, 1.53, -0.3, null, 16); cyl(g, 0.04, 0.05, m.steel(), -0.5, 1.525, 0.0, null, 6); cyl(g, 0.026, 0.1, m.steel(), -0.69, 0.38, 0.2, 'x', 12); K.torus(g, 0.04, 0.007, M.red(), -0.74, 0.44, 0.2, 'y', 16); [-1, 1].forEach(a => [-1, 1].forEach(b => K.torus(g, 0.035, 0.012, tank, a * 0.62, 1.53, b * 0.36, 'x', 14)));
    rbox(g, 0.03, 0.02, 0.5, M.copper(), -0.64, 0.17, 0.5, 0.003, false); K.warn(g, 0.22, -0.652, 0.85, 0, '⚠ 高壓危險', -Math.PI / 2);
    plate(g, [`TR-G${k}`, `${D.genKVA} kVA ${D.genV}V/22.8kV`], 0.54, 0.953, 1.1, 0, '#fdba74', Math.PI / 2); g.size = { w: 1.9, h: 2.1, d: 1.5 }; return g;
  }

  return { mvCubicle, sstInput, sstPhase, sstOutput, dcCubicle, battery, supercap, auxTx, acPanel, stepUp, HEX };
})();
