// ═══════════════════════════════════════════════════════════════════
// 設備模型：MV 盤、SST、800 VDC 盤、電池/超級電容、變壓器、發電機升壓變壓器
// 每個函式回傳 THREE.Group，局部 +z 為正面
// ═══════════════════════════════════════════════════════════════════
const MepEquip = (() => {
  const { M, led, std, box, cyl, plate, cabinet, canvasTex } = MepKit, S = POWER, D = S.D;
  const ACC = { A: () => std('accA', 0x0ea5e9, 0.2, 0.4, { emissive: 0x0ea5e9, emissiveIntensity: 0.5 }), B: () => std('accB', 0x22c55e, 0.2, 0.4, { emissive: 0x22c55e, emissiveIntensity: 0.5 }), N: () => std('accN', 0xf59e0b, 0.2, 0.4, { emissive: 0xf59e0b, emissiveIntensity: 0.4 }) };
  const HEX = { A: '#38bdf8', B: '#4ade80', N: '#fbbf24' };
  const lamps = (g, x, y, z, cols) => cols.map((c, i) => cyl(g, 0.018, 0.02, led(c, { r: 0xef4444, g: 0x22c55e, y: 0xfbbf24, b: 0x38bdf8 }[c]), x + i * 0.07, y, z, 'z'));
  function screen(g, w, h, x, y, z, lines, color = '#38bdf8') {
    box(g, w + 0.03, h + 0.03, 0.015, M.rubber(), x, y, z - 0.006, false);
    const t = canvasTex(256, Math.round(256 * h / w), (c, W, H) => {
      c.fillStyle = '#03101f'; c.fillRect(0, 0, W, H); c.textBaseline = 'middle'; const lh = H / (lines.length + 0.4);
      lines.forEach((s, i) => { c.fillStyle = i ? '#e2e8f0' : color; c.font = `bold ${Math.min(30, lh * 0.72)}px monospace`; c.fillText(s, 12, lh * (i + 0.7), W - 20); });
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t })); m.position.set(x, y, z + 0.003); g.add(m);
  }
  const insulator = (g, x, y, z, hgt, r = 0.05) => { cyl(g, r * 0.5, hgt, M.resin(), x, y + hgt / 2, z); for (let i = 0; i < 5; i++) cyl(g, r, 0.018, M.resin(), x, y + hgt * (i + 0.6) / 5.2, z); };

  // ── 24 kV 級金屬封閉開關盤 (GIS/VCB)，0.75 W × 1.5 D ──────────────
  function mvCubicle({ title, sub, side, kind }) {
    const w = 0.74, h = 2.3, d = 1.5, zf = d / 2;
    const g = cabinet({ w, h, d, mat: M.shell(), door: 'solid', accent: ACC[side](), vents: false, inner: (p, z, yb) => {
      // 開門後可見：真空斷路器手車、三相極柱
      if (kind !== 'pt') { box(p, 0.56, 0.5, 0.06, M.core(), 0, yb + 1.0, z + 0.03); [-0.18, 0, 0.18].forEach(x => { cyl(p, 0.055, 0.42, M.resin(), x, yb + 1.0, z + 0.1); cyl(p, 0.025, 0.1, M.copper(), x, yb + 1.27, z + 0.1); }); box(p, 0.5, 0.04, 0.1, M.metal(), 0, yb + 0.72, z + 0.07); }
      else [-0.18, 0, 0.18].forEach(x => { box(p, 0.13, 0.26, 0.12, M.resin(), x, yb + 0.9, z + 0.08); cyl(p, 0.022, 0.3, M.white(), x, yb + 1.22, z + 0.08); });
      [-0.18, 0, 0.18].forEach((x, i) => cyl(p, 0.03, 0.5, std('ph' + i, [0xef4444, 0xfbbf24, 0x3b82f6][i]), x, yb + 0.3, z + 0.08));   // 電纜頭
    } });
    const pv = g.door, cx = g.doorW / 2;
    // 低壓室：保護電驛 + 指示燈；斷路器室：觀察窗 + 模擬母線
    screen(pv, 0.3, 0.17, cx - 0.1, 0.86, 0.02, kind === 'pt' ? ['MOF / PT', '22.8 kV', '60 Hz'] : ['50/51 50N/51N', '22.8 kV', kind === 'tie' ? '25 同步檢定' : '27 59 81']);
    const [lamp] = lamps(pv, cx + 0.14, 0.9, 0.02, ['r', 'y']);
    const mimic = std('mimic', 0xdc2626, 0.1, 0.6), mz = 0.016;
    box(pv, 0.5, 0.02, 0.006, mimic, cx, 0.62, mz, false); box(pv, 0.02, 0.9, 0.006, mimic, cx, 0.17, mz, false);
    box(pv, 0.12, 0.16, 0.012, M.white(), cx, 0.2, mz + 0.002, false); const bar = box(pv, 0.02, 0.1, 0.016, led('r', 0xef4444), cx, 0.2, mz + 0.004, false);
    // 紅 = 閉合 (標示棒直立)，綠 = 開路 (標示棒橫置)
    g.setBreaker = on => { lamp.material = bar.material = on ? led('r', 0xef4444) : led('g', 0x22c55e); bar.rotation.z = on ? 0 : Math.PI / 2; };
    box(pv, 0.22, 0.12, 0.012, M.rubber(), cx - 0.18, 0.2, mz, false);                   // 觀察窗
    [0.55, -0.35].forEach(y => box(pv, g.doorW, 0.006, 0.004, M.dark(), cx, y, mz, false));   // 隔室分界
    plate(pv, [title, sub], 0.56, cx, -0.62, 0.018, HEX[side]);
    box(g, w * 0.8, 0.12, d * 0.5, M.dark(), 0, h + 0.16, -0.2);                          // 洩壓通道
    return g;
  }

  // ── SST 固態變壓器：MV 輸入櫃 / 三相功率模組櫃 / DC 輸出櫃 ───────────
  function sstInput(side) {
    const g = cabinet({ w: 1.0, d: 1.3, mat: M.sst(), door: 'solid', accent: ACC[side](), inner: (p, z, yb) => {
      [-0.28, 0, 0.28].forEach((x, i) => { insulator(p, x, yb + 1.3, z + 0.09, 0.4, 0.06); cyl(p, 0.05, 0.5, std('ph' + i, [0xef4444, 0xfbbf24, 0x3b82f6][i]), x, yb + 1.0, z + 0.09); cyl(p, 0.085, 0.3, M.copper(), x, yb + 0.5, z + 0.1); });   // 熔絲、濾波電抗
    } });
    const cx = g.doorW / 2; screen(g.door, 0.42, 0.26, cx, 0.62, 0.02, ['SST-' + side + ' HMI', '22.8kV AC IN', '800 VDC OUT'], HEX[side]); lamps(g.door, cx - 0.07, 0.38, 0.02, ['g', 'y', 'r']);
    plate(g.door, ['MV 輸入', '隔離開關 + 熔絲 + 濾波'], 0.66, cx, -0.2, 0.018, HEX[side]);
    return g;
  }
  function sstPhase(side, ph) {
    const n = S.cells.perPhase, cols = 2, rows = Math.ceil(n / cols);
    const g = cabinet({ w: 1.08, d: 1.3, mat: M.sst(), door: 'glass', accent: ACC[side](), inner: (p, z, yb) => {
      const mw = 0.46, mh = 1.86 / rows;
      for (let i = 0; i < n; i++) {
        const x = (i % cols ? 0.25 : -0.25), y = yb + 0.2 + mh * (Math.floor(i / cols) + 0.5), spare = i === n - 1;
        box(p, mw, mh - 0.035, 0.1, M.shell(), x, y, z + 0.05); box(p, mw * 0.5, mh * 0.4, 0.006, M.rubber(), x - 0.06, y, z + 0.102, false);
        box(p, 0.018, mh * 0.5, 0.03, M.metal(), x + mw / 2 - 0.04, y, z + 0.115, false);
        cyl(p, 0.012, 0.01, spare ? led('b', 0x38bdf8) : led('g', 0x22c55e), x + mw / 2 - 0.1, y + mh * 0.2, z + 0.104, 'z', 8);
        cyl(p, 0.014, 0.03, M.copper(), x + mw / 2 - 0.1, y - mh * 0.16, z + 0.112, 'z', 8);      // 液冷快接頭
      }
    } });
    plate(g, [`${ph} 相 · ${n} 級串聯`, `AFE + 高頻隔離 DC/DC (N+1)`], 0.86, 0, 2.42, 0.64, HEX[side]);
    return g;
  }
  function sstOutput(side) {
    const g = cabinet({ w: 0.9, d: 1.3, mat: M.sst(), door: 'solid', accent: ACC[side](), inner: (p, z, yb) => {
      box(p, 0.06, 1.5, 0.03, M.red(), -0.18, yb + 1.1, z + 0.08); box(p, 0.06, 1.5, 0.03, M.white(), 0.18, yb + 1.1, z + 0.08);
      for (let i = 0; i < 4; i++) cyl(p, 0.06, 0.16, M.metal(), -0.05 + (i % 2) * 0.12, yb + 0.5 + Math.floor(i / 2) * 0.2, z + 0.1);
    } });
    const cx = g.doorW / 2; plate(g.door, ['DC 輸出', `800 VDC · ${D.busA} A`], 0.62, cx, 0.3, 0.018, HEX[side]); lamps(g.door, cx - 0.07, 0.6, 0.02, ['g', 'b', 'r']);
    cyl(g.door, 0.045, 0.04, M.red(), cx, -0.1, 0.03, 'z');
    return g;
  }

  // ── 800 VDC 直流配電盤 ──────────────────────────────────────────
  function dcCubicle({ title, sub, side, w = 0.8, kind }) {
    const g = cabinet({ w, d: 1.0, mat: M.shell(), door: 'solid', accent: ACC[side](), inner: (p, z, yb) => {
      box(p, w - 0.1, 0.05, 0.02, M.red(), 0, yb + 1.95, z + 0.06); box(p, w - 0.1, 0.05, 0.02, M.white(), 0, yb + 1.82, z + 0.1);    // L+ / L− 水平母線
      const bw = kind === 'main' ? 0.5 : 0.36;
      box(p, bw, 0.42, 0.13, M.rubber(), 0, yb + 1.25, z + 0.07); box(p, bw * 0.5, 0.1, 0.006, led('b', 0x38bdf8), 0, yb + 1.34, z + 0.138, false);       // SSCB
      for (let i = 0; i < 9; i++) box(p, 0.016, 0.3, 0.1, M.metal(), -bw / 2 + 0.04 + i * (bw - 0.08) / 8, yb + 0.8, z + 0.06);                          // 散熱鰭片
      [-0.1, 0.1].forEach((x, i) => box(p, 0.05, 0.4, 0.02, i ? M.white() : M.red(), x, yb + 0.4, z + 0.07));
      box(p, w - 0.12, 0.04, 0.03, M.copper(), 0, yb + 0.12, z + 0.05);      // PE
    } });
    const cx = g.doorW / 2;
    screen(g.door, 0.3, 0.17, cx, 0.72, 0.02, kind === 'imd' ? ['IMD', 'R> 100 kΩ', '±400 V'] : ['800 VDC', kind === 'main' ? `${D.busA} A` : 'SSCB']);
    const [lamp] = lamps(g.door, cx - 0.07, 0.52, 0.02, ['r', 'y', 'b']);
    cyl(g.door, 0.06, 0.03, M.rubber(), cx, 0.2, 0.025, 'z'); const knob = box(g.door, 0.025, 0.11, 0.02, M.red(), cx, 0.2, 0.05, false);
    g.setBreaker = on => { lamp.material = on ? led('r', 0xef4444) : led('g', 0x22c55e); knob.rotation.z = on ? 0 : -Math.PI / 2; };
    plate(g.door, [title, sub], w * 0.76, cx, -0.3, 0.018, HEX[side]);
    const t = canvasTex(256, 128, c => { c.fillStyle = '#facc15'; c.fillRect(0, 0, 256, 128); c.fillStyle = '#111'; c.font = 'bold 44px sans-serif'; c.textAlign = 'center'; c.fillText('⚠ 800 VDC', 128, 56); c.font = '28px sans-serif'; c.fillText('電弧危險 ARC FLASH', 128, 102, 240); });
    const wm = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.13), new THREE.MeshBasicMaterial({ map: t })); wm.position.set(cx, -0.06, 0.018); g.door.add(wm);
    return g;
  }

  function battery(side, i) {
    const g = cabinet({ w: 0.72, d: 1.0, mat: M.dark(), doorMat: M.sst(), door: 'glass', accent: ACC[side](), inner: (p, z, yb) => {
      for (let r = 0; r < 10; r++) { const y = yb + 0.42 + r * 0.165; box(p, 0.6, 0.145, 0.1, M.core(), 0, y, z + 0.05); box(p, 0.26, 0.02, 0.02, M.metal(), 0, y - 0.03, z + 0.11, false); cyl(p, 0.01, 0.01, led('g', 0x22c55e), 0.25, y + 0.03, z + 0.104, 'z', 8); [-0.25, -0.2].forEach((x, k) => cyl(p, 0.013, 0.03, k ? M.rubber() : M.red(), x, y + 0.02, z + 0.11, 'z', 8)); }
      box(p, 0.6, 0.2, 0.12, M.bus(), 0, yb + 0.18, z + 0.06);       // 雙向 DC/DC
      screen(p, 0.2, 0.1, 0, yb + 0.19, z + 0.13, ['BMS', `${D.batCabKWh} kWh`]);
    } });
    plate(g, [`BAT-${side}${i}`, `${D.batCabKW} kW / ${D.batCabKWh} kWh`], 0.5, 0, 2.39, 0.4, '#c4b5fd');
    return g;
  }
  function supercap(side) {
    const g = cabinet({ w: 0.9, d: 1.0, mat: M.dark(), doorMat: M.sst(), door: 'glass', accent: ACC[side](), inner: (p, z, yb) => {
      for (let r = 0; r < 7; r++) for (let c = 0; c < 6; c++) cyl(p, 0.05, 0.16, M.metal(), -0.33 + c * 0.132, yb + 0.62 + r * 0.205, z + 0.09);
      box(p, 0.76, 0.34, 0.12, M.bus(), 0, yb + 0.25, z + 0.06);
    } });
    plate(g, [`CAP-${side} 超級電容`, `${D.capKW} kW × ${D.capSec} s`], 0.62, 0, 2.39, 0.4, '#f0abfc');
    return g;
  }

  // ── 輔助變壓器 (模鑄乾式) 與低壓盤 ────────────────────────────────
  function auxTx(side) {
    const g = new THREE.Group(), w = 1.6, h = 1.9, d = 1.1;
    box(g, w, 0.1, d, M.base(), 0, 0.05, 0); box(g, w, 0.04, d, M.shell(), 0, h, 0);
    [-1, 1].forEach(a => [-1, 1].forEach(b => box(g, 0.05, h, 0.05, M.shell(), a * (w / 2 - 0.025), h / 2, b * (d / 2 - 0.025))));
    box(g, w - 0.04, h - 0.1, 0.02, M.shell(), 0, h / 2, -d / 2 + 0.02);
    const gl = box(g, w - 0.1, h - 0.16, 0.01, M.glass(), 0, h / 2, d / 2 - 0.02, false); gl.castShadow = false;
    [0.3, 1.45].forEach(y => box(g, 1.36, 0.16, 0.24, M.core(), 0, y, 0));
    [-0.45, 0, 0.45].forEach(x => { cyl(g, 0.2, 0.9, M.resin(), x, 0.9, 0, null, 24); cyl(g, 0.12, 1.0, M.core(), x, 0.9, 0); box(g, 0.05, 0.05, 0.12, M.copper(), x, 1.2, 0.22); });
    plate(g, [`TR-X${side}`, `${D.auxKVA} kVA 22.8kV/380V`], 0.8, 0, 1.72, d / 2 + 0.005, HEX[side]);
    g.size = { w, h, d }; return g;
  }
  function acPanel(side) {
    const g = cabinet({ w: 0.9, h: 1.9, d: 0.6, mat: M.shell(), door: 'solid', accent: ACC[side](), inner: (p, z, yb) => { for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) { box(p, 0.2, 0.26, 0.08, M.rubber(), -0.26 + c * 0.26, yb + 0.5 + r * 0.34, z + 0.05); box(p, 0.03, 0.08, 0.03, M.white(), -0.26 + c * 0.26, yb + 0.5 + r * 0.34, z + 0.1, false); } } });
    const cx = g.doorW / 2; plate(g.door, [`MCC-${side}`, '380 VAC 輔機/冰機'], 0.6, cx, 0.35, 0.018, HEX[side]); lamps(g.door, cx - 0.07, 0.6, 0.02, ['r', 'y', 'b']);
    return g;
  }
  // 發電機升壓變壓器 (戶外油浸式)
  function stepUp(k) {
    const g = new THREE.Group(), tank = std('txTank', 0x5b6f62, 0.4, 0.5);
    box(g, 2.2, 0.15, 1.9, std('conc', 0x6b7280, 0, 0.95), 0, 0.075, 0); box(g, 1.3, 1.3, 0.8, tank, 0, 0.85, 0);
    [-1, 1].forEach(s => { for (let i = 0; i < 9; i++) box(g, 0.03, 1.0, 0.26, tank, -0.54 + i * 0.135, 0.85, s * 0.54); });
    [-0.35, 0, 0.35].forEach(x => { insulator(g, x, 1.5, 0.15, 0.42, 0.07); cyl(g, 0.02, 0.1, M.copper(), x, 1.96, 0.15); });
    cyl(g, 0.16, 1.0, tank, 0, 1.75, -0.28, 'x', 20);
    plate(g, [`TR-G${k}`, `${D.genKVA} kVA ${D.genV}V/22.8kV`], 0.8, 0.7, 1.0, 0, '#fdba74', Math.PI / 2);
    g.size = { w: 1.5, h: 2.0, d: 1.5 }; return g;
  }

  return { mvCubicle, sstInput, sstPhase, sstOutput, dcCubicle, battery, supercap, auxTx, acPanel, stepUp, HEX };
})();
