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

  function exportJson(state, showToast) {
    const D = global.HF_EQUIP;
    const payload = {
      app: 'HydroFlow Studio Pro v10.0',
      version: 9,
      layoutVersion: 9,
      scenario: state.scenario,
      projectName: state.projectName,
      fluidKey: state.fluidKey,
      diversity: state.diversity,
      redundancy: state.redundancy,
      routeStyle: state.routeStyle,
      loopFactor: state.loopFactor,
      cardMode: D.VIEW.compact ? 'compact' : 'detail',
      nodes: state.nodes,
      pipes: state.pipes
    };
    triggerDownload(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      `HydroFlow_v10_${state.scenario}.json`
    );
    showToast('已儲存專案 JSON 檔');
  }

  function exportSvg(svgEl, state, showToast) {
    const clone = svgEl.cloneNode(true);
    const bg = clone.querySelector('#gridBg');
    if (bg) bg.setAttribute('fill', '#F8FAFC');
    triggerDownload(
      new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' }),
      `HydroFlow_v10_${state.scenario}.svg`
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
      const lines = [['段號', '系統迴路', '起點', '終點', '管徑DN', '流量(LPM)', '流速(m/s)', '單程長(m)', '迴路壓降(kPa)'].join(',')];
      pipes.forEach((p, i) => lines.push([
        i + 1, p.loopType, comp.nodeMap[p.upId]?.tag || '', comp.nodeMap[p.dnId]?.tag || '',
        `DN${p.dn}`, p.flowLpm.toFixed(1), p.v.toFixed(2), p.lengthM, p.loopDpKpa.toFixed(2)
      ].join(',')));
      triggerDownload(new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' }), `HydroFlow_v10_${state.scenario}.csv`);
      showToast('已匯出 CSV 計算書');
      return;
    }

    const wb = new global.ExcelJS.Workbook();
    wb.creator = 'HydroFlow Studio Pro v10.0';
    wb.created = new Date();

    const tankEstimate = scen.tankMode === 'buffer'
      ? { label: '5 分鐘應急蓄冷緩衝水槽', val: `${((comp.designLpm * 5) / 1000).toFixed(1)} m³`, sub: `依設計流量 ${Math.round(comp.designLpm)} LPM × 5 min` }
      : { label: '閉式系統定壓膨脹水箱', val: `${Math.max(100, Math.round(comp.sysWaterVolM3 * 1000 * 0.045)).toLocaleString()} L`, sub: `系統水容積 ${comp.sysWaterVolM3.toFixed(2)} m³ × 4.5%` };

    // Sheet 1: Preliminary Design Summary
    const ws0 = wb.addWorksheet('初步設計總表 Preliminary');
    ws0.mergeCells('A1:C1');
    ws0.getCell('A1').value = `${state.projectName} — 初步設計計算總表 (${scen.short})`;
    ws0.getCell('A1').font = { name: 'Microsoft JhengHei', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    ws0.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    ws0.getRow(1).height = 28;
    ws0.addRow(['項目 Item', '計算結果 Value', '單位 / 說明']).font = { bold: true };
    [
      ['專案情境與水溫基準', scen.tempBasis, comp.fluid.label],
      ['同時使用率 Diversity', state.diversity, '主機/泵浦設計係數'],
      ['設備冗餘配置 Redundancy', state.redundancy, `${comp.dutyN} 運 ${comp.standbyN} 備`],
      ['已連線設備總負荷 (Gross)', Number(comp.connectedGrossKw.toFixed(1)), `kW (${comp.grossRt.toFixed(1)} RT)`],
      ['設計冷卻負荷 (含使用率)', Number(comp.designKw.toFixed(1)), `kW (${comp.designRt.toFixed(1)} RT)`],
      ['系統設計總流量', Number(comp.designLpm.toFixed(1)), `LPM (${(comp.designLpm * 0.06).toFixed(1)} m³/h)`],
      ['建議冰水主機選型', `${comp.dutyN + comp.standbyN} 台 × ${comp.unitChillerRt} RT`, `${comp.dutyN} 運 ${comp.standbyN} 備`],
      ['建議冰水泵組選型', `${comp.dutyN + comp.standbyN} 台 · ${Math.round(comp.flowPerPumpLpm)} LPM · ${comp.designHeadM.toFixed(1)} mAq`, `建議馬達 ${comp.recMotorKw} kW`],
      [tankEstimate.label, tankEstimate.val, tankEstimate.sub],
      ['一次側最不利設計揚程 (+15%)', Number(comp.designHeadKpa.toFixed(1)), `kPa (${comp.designHeadM.toFixed(1)} mAq)`],
      ['管網保有總水量', Number(comp.sysWaterVolM3.toFixed(2)), 'm³'],
      ['主機壓縮機總耗電', Number((comp.plantKwe || 0).toFixed(1)), comp.designRt > 0 ? `kWe (${((comp.plantKwe || 0) / comp.designRt).toFixed(3)} kW/RT)` : 'kWe']
    ].forEach(r => ws0.addRow(r));
    ws0.columns = [{ width: 28 }, { width: 32 }, { width: 34 }];

    // Sheet 2: Piping Detail
    const ws1 = wb.addWorksheet('管路水力明細 Piping', { views: [{ state: 'frozen', ySplit: 2 }] });
    ws1.addRow(['段號', '系統迴路', '起點端口', '終點端口', '管徑 DN', '材質', '流量 (LPM)', '流速 (m/s)', '比摩阻 (Pa/m)', '單程長 (m)', '管件(%)', '迴路壓降 (kPa)', '最不利迴路', '檢核']).font = { bold: true };
    pipes.forEach((p, idx) => {
      ws1.addRow([
        idx + 1, p.loopType,
        `${comp.nodeMap[p.upId]?.tag || ''}:${p.upPort?.id || ''}`,
        `${comp.nodeMap[p.dnId]?.tag || ''}:${p.dnPort?.id || ''}`,
        `DN${p.dn}`, (D.MATERIALS[p.material || 'steel']?.label || 'Sch40').split(' ')[0],
        Number(p.flowLpm.toFixed(1)), Number(p.v.toFixed(2)), Number(p.dpPerM.toFixed(1)),
        Number((p.lengthM || 0).toFixed(1)), Number(p.fittingPct ?? 25),
        Number(p.loopDpKpa.toFixed(2)), comp.criticalPipeIds.has(p.id) ? '★ 最不利' : '—', p.vs.label
      ]);
    });
    if (pipes.length) {
      ws1.addRow(['合計', '', '', '', '', '', '', '', '', { formula: `SUM(J2:J${pipes.length + 1})` }, '', { formula: `SUM(L2:L${pipes.length + 1})` }, '', '']).font = { bold: true };
    }
    ws1.columns = [7, 11, 20, 20, 10, 11, 12, 11, 13, 12, 10, 14, 12, 10].map(w => ({ width: w }));

    // Sheet 3: Pipe BOQ
    const ws2 = wb.addWorksheet('管徑材料統計 BOQ');
    ws2.addRow(['管徑 DN', '段數', '單程長 (m)', '總管長 (m)', '管內水量 (L)']).font = { bold: true };
    const dnAgg = {};
    pipes.forEach(p => {
      if (!dnAgg[p.dn]) dnAgg[p.dn] = { dn: p.dn, count: 0, len1: 0, len2: 0, volL: 0 };
      dnAgg[p.dn].len2 += (Number(p.lengthM) || 0) * p.qtyFactor;
      dnAgg[p.dn].count += 1; dnAgg[p.dn].len1 += (Number(p.lengthM) || 0); dnAgg[p.dn].volL += p.volM3 * 1000;
    });
    const boq = Object.values(dnAgg).sort((a, b) => a.dn - b.dn);
    boq.forEach(r => ws2.addRow([`DN${r.dn}`, r.count, Number(r.len1.toFixed(1)), Number(r.len2.toFixed(1)), Math.round(r.volL)]));
    if (boq.length) {
      ws2.addRow(['合計', { formula: `SUM(B2:B${boq.length + 1})` }, { formula: `SUM(C2:C${boq.length + 1})` }, { formula: `SUM(D2:D${boq.length + 1})` }, { formula: `SUM(E2:E${boq.length + 1})` }]).font = { bold: true };
    }
    ws2.columns = [{ width: 12 }, { width: 10 }, { width: 14 }, { width: 14 }, { width: 14 }];

    // Sheet 4: Equipment detail (溫度 / 主機耗電 / 泵浦揚程 / 設備與內建閥件壓損)
    const TRIM = global.HF_TRIM;
    const nodes = state.nodes.filter(n => !(D.EQUIP_DEFS[n.type] || {}).hidden);
    const r1 = v => (v == null || !isFinite(v)) ? '' : Number(v.toFixed(1));
    const trimText = (trim, s) => TRIM.ORDER.filter(k => Number(trim[s][k]) > 0)
      .map(k => TRIM.ITEMS[k].name + (trim[s][k] > 1 ? '×' + trim[s][k] : '')).join('、');
    const ws3 = wb.addWorksheet('設備明細 Equipment', { views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }] });
    ws3.addRow(['設備編號', '設備類型', '工程角色', '台數 Qty', '負荷 (kW)', '流量 (LPM)', '供水 (°C)', '回水 (°C)',
      '主機負載 (RT)', '負載率 (%)', 'COP', '壓縮機 (kWe)', '泵揚程 (m)', '泵軸功率 (kW)', '泵馬達 (kW)',
      '本體 ΔP (kPa)', '閥件 ΔP (kPa)', '設備+閥件 (kPa)', '進水側閥件', '出水側閥件']).font = { bold: true };
    nodes.forEach(n => {
      const def = D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;
      const totKw = comp.ownKw[n.id] || comp.hxSecKw[n.id] || comp.cwKwByNode?.[n.id] || 0;
      const lpm = comp.nodeTotalOutLpm[n.id] || comp.cwLpmByNode?.[n.id] || 0;
      const tp = comp.temps?.[n.id] || {};
      const si = comp.sourceInfo?.[n.id];
      const pd = comp.pumpDuty?.[n.id];
      const li = comp.nodeLossInfo?.[n.id] || { equip: 0, trimKpa: 0, total: 0 };
      const trim = TRIM.getTrim(n, def);
      ws3.addRow([
        n.tag || '', def.name, def.role, (D.standbyUnits(n) ? `${D.dutyUnits(n)}+${D.standbyUnits(n)}` : (n.isStandby ? '備用' : D.dutyUnits(n))),
        r1(si ? si.loadKw : totKw), r1(lpm), r1(tp.sup), r1(tp.ret),
        si ? r1(si.loadRt) : '', si && si.capRt ? Math.round(si.loadPct) : '', si && si.cop ? si.cop : '', si && si.cop ? r1(si.kwe) : '',
        pd ? r1(pd.headM) : '', pd ? Number(pd.shaftKw.toFixed(2)) : '', pd ? pd.motorKw : '',
        r1(li.equip), Number(li.trimKpa.toFixed(2)), r1(li.total),
        trimText(trim, 'in'), trimText(trim, 'out')
      ]);
    });
    if (nodes.length) {
      const L = nodes.length + 1;
      ws3.addRow(['合計', '', '', '', '', '', '', '', { formula: `SUM(I2:I${L})` }, '', '', { formula: `SUM(L2:L${L})` }, '', { formula: `SUM(N2:N${L})` }, { formula: `SUM(O2:O${L})` }]).font = { bold: true };
    }
    ws3.columns = [15, 18, 12, 9, 11, 12, 9, 9, 12, 10, 7, 12, 11, 13, 11, 12, 12, 14, 34, 34].map(w => ({ width: w }));

    // Sheet 5: 內建閥件數量統計 (依名稱 × 接管 DN)
    const ws4 = wb.addWorksheet('閥件清單 Valves', { views: [{ state: 'frozen', ySplit: 1 }] });
    ws4.addRow(['閥件名稱', '口徑 DN', '數量', '安裝設備']).font = { bold: true };
    const vboq = TRIM.buildBoq(state, comp);
    vboq.forEach(r => ws4.addRow([r.name, r.dn ? `DN${r.dn}` : '—', r.qty, r.tags.join('、')]));
    if (vboq.length) ws4.addRow(['合計', '', { formula: `SUM(C2:C${vboq.length + 1})` }, '']).font = { bold: true };
    ws4.columns = [{ width: 18 }, { width: 10 }, { width: 8 }, { width: 60 }];

    const buf = await wb.xlsx.writeBuffer();
    triggerDownload(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `HydroFlow_v10_${state.scenario}_${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast('已匯出 5 工作表工程計算書 (.xlsx)');
  }

  global.HF_EXPORT = { exportJson, exportSvg, exportExcel };
})(typeof window !== 'undefined' ? window : globalThis);
