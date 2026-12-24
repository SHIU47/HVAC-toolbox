// ═══════════════════════════════════════════════════════════════════
// 單線圖 (SVG)：依情境即時顯示帶電路徑、斷路器開閉與 kW / A
// ═══════════════════════════════════════════════════════════════════
const SLD = (() => {
  const OFF = '#475569', C = { hv: '#ef4444', mv: '#f59e0b', gen: '#f97316', A: '#38bdf8', B: '#4ade80', bat: '#a78bfa', cap: '#e879f9', aux: '#94a3b8' };
  const f0 = v => Math.round(v).toLocaleString();
  function render(s) {
    const F = s.flow, o = [], on = (b, c) => (b ? c : OFF);
    const line = (x1, y1, x2, y2, c, w = 3) => o.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`);
    const flow = (x1, y1, x2, y2, dir, c, w = 3) => { line(x1, y1, x2, y2, on(dir, c), w); if (dir) o.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#fff" stroke-opacity=".75" stroke-width="1.4" stroke-dasharray="5 11" class="${dir > 0 ? 'sld-f' : 'sld-r'}"/>`); };
    const txt = (x, y, t, c = '#e2e8f0', sz = 12, a = 'middle', w = 600) => o.push(`<text x="${x}" y="${y}" fill="${c}" font-size="${sz}" text-anchor="${a}" font-weight="${w}">${t}</text>`);
    // 斷路器：閉合=實心、開路=空心
    const cb = (x, y, closed, name, side = 1) => { o.push(`<rect x="${x - 8}" y="${y - 8}" width="16" height="16" rx="2" fill="${closed ? '#dc2626' : '#0b1220'}" stroke="${closed ? '#fca5a5' : '#22c55e'}" stroke-width="2"/>`); if (name) txt(x + side * 13, y + 4, name, '#94a3b8', 10, side > 0 ? 'start' : 'end', 500); };
    const blk = (x, y, w, h, t, sub, c, live) => { o.push(`<rect x="${x - w / 2}" y="${y}" width="${w}" height="${h}" rx="7" fill="#0f172a" stroke="${on(live, c)}" stroke-width="2"/>`); txt(x, y + h / 2 + (sub ? -3 : 4), t, live ? '#fff' : '#94a3b8', 13, 'middle', 800); if (sub) txt(x, y + h / 2 + 14, sub, on(live, c), 11); };

    const y = { util: 20, mv: 150, sst: 225, dc: 350, rack: 470 };
    const XS = { A: 270, B: 830 }, busLive = { A: s.scen !== 'utilityFail', B: s.scen !== 'utilityFail' };
    ['A', 'B'].forEach((k, i) => {
      const x = XS[k], m = i ? 1 : -1, d = s[k], c = C[k], gl = busLive[k];
      // 市電
      const u = F['mv' + k], xu = x + m * 70;
      blk(xu, y.util, 170, 42, `MTR-${k} ${POWER.D.hvKV}/${POWER.D.mvKV} kV`, u ? f0(s['grid' + k]) + ' kW' : '無電壓', C.mv, u);
      flow(xu, y.util + 42, xu, y.mv, u, C.mv); cb(xu, 100, u, '52-U' + k, m);
      blk(xu, -78, 170, 42, `${POWER.D.hvKV} kV 線路 ${k}`, u ? '受電中' : '失電', C.hv, u); flow(xu, -36, xu, y.util, u, C.hv); cb(xu, -8, u, '52H-' + k, m);
      // 發電機
      const g = F['gen' + k], xg = x - m * 110;
      blk(xg, y.util, 130, 42, `EDG-0${i + 1} + TR-G${i + 1}`, g ? f0(s.genKW / 2) + ' kW' : s.scen === 'utilityFail' ? '啟動中' : '待命', C.gen, g);
      flow(xg, y.util + 42, xg, y.mv, g, C.gen); cb(xg, 100, g, '52-G' + (i + 1), -m);
      // MV 母線
      line(x - 180, y.mv, x + 180, y.mv, on(gl, C.mv), 7); txt(x + m * 178, y.mv - 9, `MV Bus-${k} 22.8 kV`, '#fcd34d', 11, i ? 'end' : 'start');
      // SST
      const sv = F['sst' + k];
      flow(x, y.mv, x, y.sst, sv, C.mv); cb(x, 190, sv, '52-S' + k, m);
      blk(x, y.sst, 190, 56, `SST-${k} ${POWER.D.sstKW} kW`, sv ? `${d.sstPct.toFixed(0)}% 載 · 效率 ${(d.sstEff * 100).toFixed(2)}%` : s.scen === 'bypass' ? '隔離維修' : '停止', c, sv);
      flow(x, y.sst + 56, x, y.dc, sv, c); cb(x, 317, sv, `SSCB-${k}`, m);
      // 輔助
      const xa = x + m * 140; flow(xa, y.mv, xa, y.sst, F['aux' + k], C.aux, 2); cb(xa, 190, F['aux' + k], '', m);
      blk(xa, y.sst, 82, 56, 'TR-X' + k, F['aux' + k] ? f0(d.aux) + ' kW' : '停電', C.aux, F['aux' + k]);
      // DC 母線
      const dl = s[k].vdc > 0; line(x - 180, y.dc, x + 180, y.dc, on(dl, c), 7); txt(x + m * 178, y.dc - 9, `800 VDC Bus-${k}　${dl ? d.vdc.toFixed(0) + ' V' : '0 V'}`, on(dl, c), 11, i ? 'end' : 'start');
      const b = F['bat' + k], xb = x + m * 130, xc = x + m * 50;
      flow(xb, y.dc + 70, xb, y.dc, b, C.bat); cb(xb, y.dc + 35, dl, '', m); blk(xb, y.dc + 70, 120, 46, '電池 ' + POWER.sideKWh + ' kWh', b > 0 ? `放電 ${f0(d.batKW)} kW` : b < 0 ? `充電 ${f0(d.charge)} kW` : dl ? '浮充待命' : '隔離', C.bat, dl);
      flow(xc - 0, y.dc + 30, xc, y.dc, 0, C.cap, 2); line(xc, y.dc, xc, y.dc + 30, on(dl, C.cap), 2); line(xc - 14, y.dc + 30, xc + 14, y.dc + 30, on(dl, C.cap), 3); line(xc - 14, y.dc + 37, xc + 14, y.dc + 37, on(dl, C.cap), 3); txt(xc, y.dc + 54, '超級電容', on(dl, C.cap), 10);
      // 幹線
      const xr = x - m * 90, xe = 550 + m * 60;
      flow(xr, y.dc, xr, 440, F['dc' + k], c); cb(xr, y.dc + 35, F['dc' + k], `${f0(d.amp)} A`, -m);
      flow(xr, 440, xe, 440, F['dc' + k], c); flow(xe, 440, xe, y.rack, F['dc' + k], c);
    });
    // 母聯
    line(450, y.mv, 650, y.mv, on(F.tie, C.mv), 5); if (F.tie) flow(650, y.mv, 450, y.mv, 1, C.mv, 5); cb(550, y.mv, F.tie, ''); txt(550, y.mv + 26, F.tie ? `母聯投入 ${f0(s.tieKW)} kW` : '母聯 N.O.', '#94a3b8', 11);
    blk(550, y.rack, 300, 50, `白區 IT 負載 ${f0(s.itKW)} kW`, '800 VDC 入櫃 → DC/DC 54 / 12 V', '#8add12', true);
    txt(40, 515, '■ 閉合　', '#fca5a5', 11, 'start'); txt(100, 515, '□ 開路', '#86efac', 11, 'start');
    return `<svg viewBox="0 -90 1100 620" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI, Microsoft JhengHei, sans-serif">${o.join('')}</svg>`;
  }
  return { render };
})();
