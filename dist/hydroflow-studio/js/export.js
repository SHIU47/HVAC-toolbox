(function (global) {
  'use strict';

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  // 檔名：專案名稱 + 本地日期，去除 Windows 不允許的字元
  function fileName(state, ext) {
    const safe = String(state.projectName || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[. ]+$/, '') || '未命名專案';
    const d = new Date(), p2 = v => String(v).padStart(2, '0');
    return `HydroFlow_${safe}_${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.${ext}`;
  }

  function exportJson(state, showToast) {
    const D = global.HF_EQUIP;
    const payload = {
      app: 'HydroFlow Studio Pro v10.0',
      version: 9,
      layoutVersion: 9,
      modelVersion: 11,
      scenario: state.scenario,
      projectName: state.projectName,
      fluidKey: state.fluidKey,
      diversity: state.diversity,
      redundancy: state.redundancy,
      routeStyle: state.routeStyle,
      loopFactor: state.loopFactor,
      showReturn: state.showReturn,
      showZones: state.showZones !== false,
      labelMode: state.labelMode,
      cardMode: D.VIEW.compact ? 'compact' : 'detail',
      nodes: state.nodes,
      pipes: state.pipes
    };
    triggerDownload(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      fileName(state, 'json')
    );
    showToast('已儲存專案 JSON 檔');
  }

  // 呼叫前畫面須為完整 (非簡化) 圖面，見 app.js withFullDrawing
  function exportSvg(svgEl, state, showToast) {
    const OPS = global.HF_OPS, pad = 60;
    let box = { x: 0, y: 0, w: 1200, h: 800 };
    if (state.nodes.length) {
      // 管線可能繞到設備外側，一併納入範圍
      const b = OPS.bounds(state, state.nodes.map(n => n.id));
      const pts = Object.values(state.geoms || {}).flatMap(g => g.pts || []);
      const x0 = pts.reduce((m, p) => Math.min(m, p.x), b.x), y0 = pts.reduce((m, p) => Math.min(m, p.y), b.y);
      const x1 = pts.reduce((m, p) => Math.max(m, p.x), b.x + b.w), y1 = pts.reduce((m, p) => Math.max(m, p.y), b.y + b.h);
      box = { x: Math.floor(x0 - pad), y: Math.floor(y0 - pad), w: Math.ceil(x1 - x0 + pad * 2), h: Math.ceil(y1 - y0 + pad * 2) };
    }
    const clone = svgEl.cloneNode(true);
    const set = (el, attrs) => Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    set(clone, { viewBox: `${box.x} ${box.y} ${box.w} ${box.h}`, width: box.w, height: box.h });
    clone.querySelector('#viewportGroup').removeAttribute('transform');
    set(clone.querySelector('#gridBg'), { x: box.x, y: box.y, width: box.w, height: box.h, fill: '#F8FAFC' });
    clone.querySelectorAll('.pipe-flow-anim, .pipe-hit-glow, #ghostPipe, #snapRing, #gridMinor, #gridMajor, #critGlow').forEach(el => el.remove());
    clone.querySelectorAll('.port-hit > circle:not(.port-circle)').forEach(el => el.remove()); // 只移除透明感應區，保留接口圓點
    // 外部 CSS 不會跟著檔案走，圖面需要的樣式直接寫進檔內
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = `
      .svg-node.standby { opacity: 0.62; }
      .svg-node.has-warn > rect:first-child { stroke-dasharray: 5 3; }
      text { font-family: "Plus Jakarta Sans", "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif; }
      text[font-family^="JetBrains"] { font-family: "JetBrains Mono", Consolas, "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", monospace; }
    `;
    clone.querySelector('defs').prepend(style);
    triggerDownload(
      new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' }),
      fileName(state, 'svg')
    );
    showToast('已匯出向量 SVG 圖檔');
  }

  async function exportExcel(state, showToast) {
    const D = global.HF_EQUIP;
    const S = global.HF_SCENARIOS;
    const comp = state.computed;
    const pipes = Object.values(comp.pipeResults);
    const scen = S.SCENARIOS[state.scenario] || S.SCENARIOS.cleanroom;

    if (typeof global.ExcelJS === 'undefined') {
      const q = v => { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }; // RFC 4180
      const rows = [['段號', '系統迴路', '供/回', '起點', '終點', '管徑DN', '流量(LPM)', '流速(m/s)', '單程長(m)', '迴路壓降(kPa)']];
      pipes.forEach((p, i) => rows.push([
        i + 1, p.loopType, p.isReturn ? '回水' : '供水', comp.nodeMap[p.upId]?.tag, comp.nodeMap[p.dnId]?.tag,
        `DN${p.dn}`, p.flowLpm.toFixed(1), p.v.toFixed(2), Number(p.lengthM) || 0, p.loopDpKpa.toFixed(2)
      ]));
      triggerDownload(new Blob(['\uFEFF' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' }), fileName(state, 'csv'));
      showToast('離線模式：已改匯出簡易管段 CSV', 5000);
      return;
    }

    const wb = new global.ExcelJS.Workbook();
    wb.creator = 'HydroFlow Studio Pro v10.0';
    wb.created = new Date();

    // 共用樣式：表頭深底白字、合計列粗體加上框線；公式同時寫入計算結果，免重算的檢視器也看得到
    const styleHeaderRow = row => {
      row.height = 32;
      row.eachCell({ includeEmpty: true }, c => {
        c.font = { name: 'Microsoft JhengHei', bold: true, color: { argb: 'FFFFFFFF' } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
        c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      });
    };
    const styleTotalRow = row => row.eachCell({ includeEmpty: true }, c => {
      c.font = { bold: true };
      c.border = { top: { style: 'thin', color: { argb: 'FF475569' } } };
    });
    const setFormats = (ws, fmts) => Object.entries(fmts).forEach(([col, f]) => { ws.getColumn(col).numFmt = f; });
    const sumOf = (ws, col, last) => {
      let result = 0;
      for (let r = 2; r <= last; r++) { const v = ws.getCell(`${col}${r}`).value; if (typeof v === 'number') result += v; }
      return { formula: `SUM(${col}2:${col}${last})`, result: Number(result.toFixed(2)) };
    };
    const frozen = (ySplit, xSplit) => ({ views: [{ state: 'frozen', ySplit, xSplit: xSplit || 0 }] });

    const tankEstimate = scen.tankMode === 'buffer'
      ? { label: '5 分鐘應急蓄冷緩衝水槽', val: `${((comp.designLpm * 5) / 1000).toFixed(1)} m³`, sub: `依設計流量 ${Math.round(comp.designLpm)} LPM × 5 min` }
      : global.HF_HYD.expansionSummary(comp);

    // Sheet 1: Preliminary Design Summary
    const ws0 = wb.addWorksheet('初步設計總表 Preliminary', frozen(2));
    ws0.mergeCells('A1:C1');
    ws0.getCell('A1').value = `${state.projectName} — 初步設計計算總表 (${scen.short})`;
    ws0.getCell('A1').font = { name: 'Microsoft JhengHei', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    ws0.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    ws0.getRow(1).height = 28;
    styleHeaderRow(ws0.addRow(['項目 Item', '計算結果 Value', '單位 / 說明']));
    const ps = global.HF_HYD.plantSizing(state.nodes, comp);
    const sizingRows = ps.split
      ? [
        ...ps.sources.map(s => [`建議主機 ${s.tag} (${s.supT.toFixed(0)}°C)`, `${s.duty + s.standby} 台 × ${s.rt} RT`, `${s.duty} 運 ${s.standby} 備`]),
        ...ps.pumps.map(p => [`泵組 ${p.tag}`, `${p.duty + p.standby} 台 · ${Math.round(p.perLpm)} LPM · ${p.headM.toFixed(1)} ${p.headUnit}`, `${p.duty} 運 ${p.standby} 備 · 單台馬達 ${D.motorText(p.motorKw, p.motorOver)}`])
      ]
      : [
        ['建議冰水主機選型', `${comp.dutyN + comp.standbyN} 台 × ${comp.unitChillerRt} RT`, `${comp.dutyN} 運 ${comp.standbyN} 備`],
        [comp.decBestPath.totalKpa > 0 ? '建議一次側泵組 (二次泵見設備明細)' : '建議冰水泵組選型', `${comp.dutyN + comp.standbyN} 台 · ${Math.round(comp.flowPerPumpLpm)} LPM · ${comp.designHeadM.toFixed(1)} ${comp.headUnit}`, `建議馬達 ${D.motorText(comp.recMotorKw, comp.recMotorOver)}`]
      ];
    [
      ['專案情境與水溫基準', scen.tempBasis, `${comp.fluid.label} · 平均水溫 ${comp.fluid.tC.toFixed(1)}°C (ρ ${comp.fluid.rho.toFixed(0)} kg/m³、cp ${comp.fluid.cp.toFixed(3)} kJ/kg·K、μ ${(comp.fluid.mu * 1000).toFixed(2)} mPa·s)`],
      ['同時使用率 Diversity', state.diversity, '主機/泵浦設計係數'],
      ['設備冗餘配置 Redundancy', state.redundancy, `${comp.dutyN} 運 ${comp.standbyN} 備`],
      ['已連線設備總負荷 (Gross)', Number(comp.connectedGrossKw.toFixed(1)), `kW (${comp.grossRt.toFixed(1)} RT)`],
      ['設計冷卻負荷 (含使用率)', Number(comp.designKw.toFixed(1)), `kW (${comp.designRt.toFixed(1)} RT)`],
      ['系統設計總流量', Number(comp.designLpm.toFixed(1)), `LPM (${(comp.designLpm * 0.06).toFixed(1)} m³/h)`],
      ...sizingRows,
      [tankEstimate.label, tankEstimate.val, tankEstimate.sub],
      ['一次側最不利設計揚程 (+15%)', Number(comp.designHeadKpa.toFixed(1)), `kPa (${comp.designHeadM.toFixed(1)} ${comp.headUnit})`],
      ...(comp.decBestPath.totalKpa > 0 ? [['二次泵側最不利迴路壓損', Number(comp.decBestPath.totalKpa.toFixed(1)), 'kPa (水槽/分離器之後，未含餘裕)']] : []),
      ...(comp.secBestPath.totalKpa > 0 ? [['板換/CDU 二次側最不利迴路壓損', Number(comp.secBestPath.totalKpa.toFixed(1)), 'kPa (未含餘裕)']] : []),
      ...(comp.missingReturnWarn ? [['注意：單程 ×1 未畫回水管', '揚程不含回水管損', '請補畫回水管或改用供回 ×2']] : []),
      ...(comp.hasCycle ? [['注意：供水管接成環路', '環路流量無法計算', [...comp.cycleNodeIds].map(id => comp.nodeMap[id].tag).join('、')]] : []),
      ...(comp.orphanCount ? [['注意：未連線設備', `${comp.orphanCount} 台`, `末端負荷 ${comp.orphanKw.toFixed(1)} kW 未計入`]] : []),
      ...comp.hxCrossIds.map(id => [`注意：板換溫度交叉 ${comp.nodeMap[id].tag}`, `一次回 ${comp.temps[id].ret.toFixed(1)} / 二次回 ${comp.temps[id].secRet.toFixed(1)} °C`, '一次側回水須低於二次側回水']),
      ...(comp.freezeIds.length ? [['注意：凍結風險', comp.freezeIds.map(id => comp.nodeMap[id].tag).join('、'), `供水溫低於 ${comp.fluid.minSup}°C`]] : []),
      ['閉式一次側水量', Number(comp.sysWaterVolM3.toFixed(2)), 'm³ (管網 + 緩衝槽，不含設備內水量)'],
      ...(comp.secWaterVolM3 > 0 ? [['板換/CDU 二次側水量', Number(comp.secWaterVolM3.toFixed(2)), 'm³ (另設膨脹水箱)']] : []),
      ['主機壓縮機總耗電', Number(comp.chillerKwe.toFixed(1)), comp.chillerKwPerRt != null ? `kWe (${comp.chillerKwPerRt.toFixed(3)} kW/RT，僅計壓縮機式主機)` : 'kWe'],
      ...(comp.plantKwe - comp.chillerKwe > 0.05 ? [['乾冷器風機耗電', Number((comp.plantKwe - comp.chillerKwe).toFixed(1)), 'kWe']] : [])
    ].forEach(r => ws0.addRow(r));
    ws0.columns = [{ width: 34 }, { width: 38 }, { width: 44 }];
    ws0.getColumn(2).alignment = { horizontal: 'left' };
    ws0.getColumn(2).numFmt = '#,##0.0#';
    styleHeaderRow(ws0.getRow(2));

    // Sheet 2: Piping Detail
    const ws1 = wb.addWorksheet('管路水力明細 Piping', frozen(1));
    styleHeaderRow(ws1.addRow(['段號', '系統迴路', '供/回', '起點端口', '終點端口', '管徑 DN', '材質', '流量 (LPM)', '流速 (m/s)', '比摩阻 (Pa/m)', '單程長 (m)', '管件(%)', '迴路壓降 (kPa)', '最不利迴路', '檢核']));
    pipes.forEach((p, idx) => {
      ws1.addRow([
        idx + 1, p.loopType, p.isReturn ? '回水' : '供水',
        `${comp.nodeMap[p.upId]?.tag || ''}:${p.upPort?.id || ''}`,
        `${comp.nodeMap[p.dnId]?.tag || ''}:${p.dnPort?.id || ''}`,
        `DN${p.dn}`, (D.MATERIALS[p.material || 'steel']?.label || 'Sch40').split(' ')[0],
        Number(p.flowLpm.toFixed(1)), Number(p.v.toFixed(2)), Number(p.dpPerM.toFixed(1)),
        Number((Number(p.lengthM) || 0).toFixed(1)), Number(p.fittingPct ?? 25),
        Number(p.loopDpKpa.toFixed(2)), comp.criticalPipeIds.has(p.id) ? '★ 最不利' : '—', p.vs.label
      ]);
    });
    if (pipes.length) {
      // 並聯支路的壓降不可相加，只列最不利迴路沿程累計
      const last = pipes.length + 1;
      const supplyLen = pipes.filter(p => !p.isReturn).reduce((s, p) => s + Number((Number(p.lengthM) || 0).toFixed(1)), 0);
      styleTotalRow(ws1.addRow(['合計', '', '', '', '', '', '', '', '', '供水管長', { formula: `SUMIF(C2:C${last},"供水",K2:K${last})`, result: supplyLen }, '', '', '', '']));
      const pathRow = (label, path) => styleTotalRow(ws1.addRow(['', '', '', '', '', '', '', '', '', label, '', '', Number(path.pipeDpKpa.toFixed(2)), '', '']));
      pathRow(comp.decBestPath.totalKpa > 0 ? '最不利迴路管損 (一次側)' : '最不利迴路管損', comp.bestPath);
      if (comp.decBestPath.totalKpa > 0) pathRow('最不利迴路管損 (二次泵側)', comp.decBestPath);
    }
    ws1.columns = [7, 11, 8, 24, 24, 10, 11, 12, 11, 26, 12, 10, 14, 12, 10].map(w => ({ width: w }));
    setFormats(ws1, { H: '#,##0.0', I: '0.00', J: '0.0', K: '#,##0.0', L: '0', M: '0.00' });

    // Sheet 3: Pipe BOQ
    const ws2 = wb.addWorksheet('管徑材料統計 BOQ', frozen(1));
    styleHeaderRow(ws2.addRow(['管徑 DN', '段數', '單程長 (m)', '總管長 (m)', '管內水量 (L)']));
    const dnAgg = {};
    pipes.forEach(p => {
      if (!dnAgg[p.dn]) dnAgg[p.dn] = { dn: p.dn, count: 0, len1: 0, len2: 0, volL: 0 };
      dnAgg[p.dn].len2 += (Number(p.lengthM) || 0) * p.qtyFactor;
      dnAgg[p.dn].count += 1; dnAgg[p.dn].len1 += (Number(p.lengthM) || 0); dnAgg[p.dn].volL += p.volM3 * 1000;
    });
    const boq = Object.values(dnAgg).sort((a, b) => a.dn - b.dn);
    boq.forEach(r => ws2.addRow([`DN${r.dn}`, r.count, Number(r.len1.toFixed(1)), Number(r.len2.toFixed(1)), Math.round(r.volL)]));
    if (boq.length) {
      const last = boq.length + 1;
      styleTotalRow(ws2.addRow(['合計', ...['B', 'C', 'D', 'E'].map(c => sumOf(ws2, c, last))]));
    }
    ws2.columns = [{ width: 12 }, { width: 10 }, { width: 14 }, { width: 14 }, { width: 14 }];
    setFormats(ws2, { B: '0', C: '#,##0.0', D: '#,##0.0', E: '#,##0' });

    // Sheet 4: Equipment detail (溫度 / 主機耗電 / 泵浦揚程 / 設備與內建閥件壓損)
    const TRIM = global.HF_TRIM;
    const nodes = state.nodes.filter(n => !(D.EQUIP_DEFS[n.type] || {}).hidden);
    const r1 = v => (v == null || !isFinite(v)) ? '' : Number(v.toFixed(1));
    const trimText = (trim, s) => TRIM.ORDER.filter(k => Number(trim[s][k]) > 0)
      .map(k => TRIM.ITEMS[k].name + (trim[s][k] > 1 ? '×' + trim[s][k] : '')).join('、');
    const ws3 = wb.addWorksheet('設備明細 Equipment', frozen(1, 1));
    styleHeaderRow(ws3.addRow(['設備編號', '區域 Zone', '設備類型', '工程角色', '台數 Qty', '負荷 (kW)', '流量 (LPM)', '供水 (°C)', '回水 (°C)',
      '主機負載 (RT)', '負載率 (%)', 'COP', '壓縮機 (kWe)', '泵揚程 (m)', '單台軸功率 (kW)', '運轉總軸功率 (kW)', '單台馬達 (kW)', 'NPSHa (m)', 'NPSHr (m)', 'NPSH 裕度 (m)',
      '本體 ΔP (kPa)', '閥件 ΔP (kPa)', '設備+閥件 (kPa)', '進水側閥件', '出水側閥件']));
    nodes.forEach(n => {
      const def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;
      const totKw = comp.ownKw[n.id] || comp.hxSecKw[n.id] || comp.cwKwByNode?.[n.id] || 0;
      const lpm = comp.nodeTotalOutLpm[n.id] || comp.cwLpmByNode?.[n.id] || 0;
      const tp = comp.temps?.[n.id] || {};
      const ti = comp.towerInfo?.[n.id];
      const si = comp.sourceInfo?.[n.id];
      const pd = comp.pumpDuty?.[n.id];
      const li = comp.nodeLossInfo?.[n.id] || { equip: 0, trimKpa: 0, total: 0 };
      const trim = TRIM.getTrim(n, def);
      const supT = ti ? ti.sup : tp.sup;
      const retT = ti ? ti.ret : tp.ret;
      const isCompressor = si && si.cop && n.type !== 'DRY_COOLER';
      ws3.addRow([
        n.tag || '', n.zone || '', def.name, def.role, (D.standbyUnits(n) ? `${D.dutyUnits(n)}+${D.standbyUnits(n)}` : (n.isStandby ? '備用' : D.dutyUnits(n))),
        r1(si ? si.loadKw : totKw), r1(lpm), r1(supT), r1(retT),
        si ? r1(si.loadRt) : '', si && si.capRt ? Math.round(si.loadPct) : '', si && si.cop ? si.cop : '', isCompressor ? r1(si.kwe) : '',
        pd ? r1(pd.headM) : '', pd ? (pd.isStandby ? '備用' : Number(pd.shaftKw.toFixed(2))) : '', pd ? (pd.isStandby ? 0 : Number((pd.shaftKw * pd.duty).toFixed(2))) : '', pd ? (pd.isStandby ? '備用' : (pd.motorOver ? D.motorText(pd.motorKw, true) : pd.motorKw)) : '',
        pd && pd.npshaM != null ? Number(pd.npshaM.toFixed(2)) : '', pd && pd.npshrM != null ? Number(pd.npshrM.toFixed(1)) : '', pd && pd.npshMarginM != null ? Number(pd.npshMarginM.toFixed(2)) : '',
        r1(li.equip), Number(li.trimKpa.toFixed(2)), r1(li.total),
        trimText(trim, 'in'), trimText(trim, 'out')
      ]);
    });
    if (nodes.length) {
      const L = nodes.length + 1;
      // 單台欄位 (軸功率、馬達) 不加總，只加總整組數值
      styleTotalRow(ws3.addRow(['合計', '', '', '', '', '', '', '', '', sumOf(ws3, 'J', L), '', '', sumOf(ws3, 'M', L), '', '', sumOf(ws3, 'P', L), '', '', '', '', '', '', '', '', '']));
    }
    ws3.columns = [18, 20, 18, 12, 9, 11, 12, 9, 9, 12, 10, 7, 12, 11, 13, 14, 11, 10, 10, 11, 12, 12, 14, 34, 34].map(w => ({ width: w }));
    setFormats(ws3, { F: '#,##0.0', G: '#,##0.0', H: '0.0', I: '0.0', J: '#,##0.0', K: '0', L: '0.0#', M: '#,##0.0', N: '0.0', O: '0.00', P: '0.00', Q: '0.0#', R: '0.00', S: '0.0', T: '0.00', U: '0.0', V: '0.00', W: '0.0' });

    // Sheet 5: 內建閥件數量統計 (依名稱 × 接管 DN)
    const ws4 = wb.addWorksheet('閥件清單 Valves', frozen(1));
    styleHeaderRow(ws4.addRow(['閥件名稱', '口徑 DN', '數量', '安裝設備']));
    const vboq = TRIM.buildBoq(state, comp);
    vboq.forEach(r => ws4.addRow([r.name, r.dn ? `DN${r.dn}` : '—', r.qty, r.tags.join('、')]));
    if (vboq.length) styleTotalRow(ws4.addRow(['合計', '', sumOf(ws4, 'C', vboq.length + 1), '']));
    ws4.columns = [{ width: 18 }, { width: 10 }, { width: 8 }, { width: 60 }];
    setFormats(ws4, { C: '0' });

    // Sheet 6: 支路水力平衡與控制閥 Cv / Kv / 閥權度
    const ws5 = wb.addWorksheet('支路平衡與閥選型 Balancing', frozen(1, 1));
    styleHeaderRow(ws5.addRow(['末端設備', '所屬區域', '所屬迴路', '台數 Qty', '總流量 (LPM)', '單台流量 (LPM)', '迴路總壓降 (kPa)', '基準壓降 (kPa)', '多餘壓頭 (kPa)', '平衡建議', '單台閥 Cv', '單台閥 Kv', '建議閥 ΔP (kPa)', '閥權度 β (%)', '檢核']));
    const balRows = Object.values(comp.branchBalance || {}).sort((a, b) => a.loopLabel.localeCompare(b.loopLabel, 'zh-Hant') || b.excessKpa - a.excessKpa);
    balRows.forEach((b, i) => {
      const rIdx = i + 2;
      const n = comp.nodeMap[b.nodeId] || {};
      const qty = D.dutyUnits(n);
      const totLpm = comp.nodeTotalOutLpm[b.nodeId] || 0;
      const va = comp.valveAuth?.[b.nodeId];
      const balTxt = b.status === 'index' ? '最不利迴路 (基準)' : (b.status === 'ok' ? '差異 ≤30 kPa' : '建議平衡閥節流 / PICV');
      const chkTxt = va ? (va.isPicv ? 'PICV 正常' : (va.tier === 'low' ? '不足 (<30%)' : (va.tier === 'ok' ? '可接受 (30–50%)' : '優良 (≥50%)'))) : (b.status === 'balance' ? '需水力平衡' : '正常');
      ws5.addRow([
        n.tag || '', n.zone || '', b.loopLabel, qty, Number(totLpm.toFixed(1)), Number((totLpm / qty).toFixed(1)),
        Number(b.pathKpa.toFixed(1)), Number(b.indexKpa.toFixed(1)),
        { formula: `H${rIdx}-G${rIdx}`, result: Number(b.excessKpa.toFixed(1)) },
        balTxt, va ? Number(va.cv.toFixed(1)) : '', va ? Number(va.kv.toFixed(1)) : '',
        va ? va.recDpKpa : '', va ? Math.round(va.authority * 100) : '', chkTxt
      ]);
    });
    ws5.columns = [18, 22, 18, 9, 13, 13, 15, 14, 14, 22, 11, 11, 14, 13, 16].map(w => ({ width: w }));
    setFormats(ws5, { D: '0', E: '#,##0.0', F: '#,##0.0', G: '0.0', H: '0.0', I: '0.0', K: '0.0', L: '0.0', M: '0', N: '0' });

    const buf = await wb.xlsx.writeBuffer();
    triggerDownload(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName(state, 'xlsx'));
    showToast('已匯出 6 工作表工程計算書 (.xlsx)');
  }

  global.HF_EXPORT = { exportJson, exportSvg, exportExcel };
})(typeof window !== 'undefined' ? window : globalThis);
