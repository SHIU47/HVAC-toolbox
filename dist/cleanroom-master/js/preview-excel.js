/* ==========================================================================
   Cleanroom Master Pro v10 — Executive Excel Calculation Book (Preview)
   Pearl Ceramic Navy & Cobalt styling, dynamic CJK row heights, live =SUM
   formulas, ISO 14644-1 Classes 1-9, Return Grille & Chase, DCC T_in/T_out.
   ========================================================================== */
(function () {
  'use strict';

  const EX = {
    font: 'Microsoft JhengHei',
    navy: 'FF0F172A',
    navySoft: 'FF1E293B',
    ink: 'FF0F172A',
    inkSoft: 'FF475569',
    mute: 'FF64748B',
    blue: 'FF2563EB',
    blueDark: 'FF1D4ED8',
    blueSoft: 'FFEFF6FF',
    blueMid: 'FFDBEAFE',
    teal: 'FF0E7490',
    sectionBg: 'FFF1F5F9',
    zebra: 'FFF8FAFC',
    line: 'FFCBD5E1',
    lineSoft: 'FFE2E8F0',
    ok: 'FF059669',     okFill: 'FFECFDF5',
    warn: 'FFD97706',   warnFill: 'FFFFFBEB',
    fail: 'FFDC2626',   failFill: 'FFFEF2F2',
    info: 'FF0284C7',   infoFill: 'FFF0F9FF'
  };

  const xFill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  const xFont = (o = {}) => Object.assign({ name: EX.font, size: 10, color: { argb: EX.ink } }, o);
  const xBorderAll = (argb = EX.line, style = 'thin') => ({
    top: { style, color: { argb } },
    bottom: { style, color: { argb } },
    left: { style, color: { argb } },
    right: { style, color: { argb } }
  });

  function colLetter(n) {
    let s = '';
    while (n > 0) {
      const m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  // Estimate wrapped row height accurately for CJK + ASCII mixed strings
  function calcWrapHeight(text, colWidth, minH = 22) {
    const str = String(text || '');
    if (!str) return minH;
    const effChars = Math.max(8, (colWidth || 20) - 2);
    let lines = 0;
    str.split('\n').forEach(seg => {
      let w = 0;
      for (let i = 0; i < seg.length; i++) {
        w += seg.charCodeAt(i) > 255 ? 1.9 : 1.05;
      }
      lines += Math.max(1, Math.ceil(w / effChars));
    });
    return Math.max(minH, lines * 15 + 7);
  }

  function createSheet(wb, name, opts = {}) {
    const ws = wb.addWorksheet(name, {
      properties: { defaultRowHeight: 21 },
      views: [{ state: opts.freeze ? 'frozen' : 'normal', ySplit: opts.freeze || 0, showGridLines: false }],
      pageSetup: {
        paperSize: 9,
        orientation: opts.landscape ? 'landscape' : 'portrait',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        margins: { left: 0.35, right: 0.35, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 }
      },
      headerFooter: {
        oddHeader: '&L&8' + (project.meta?.projectName || 'Cleanroom Master Pro') + '&R&8ISO 14644-1 / -4',
        oddFooter: '&L&8' + (project.meta?.docNo || 'CR-CALC-001') + '  Rev ' + (project.meta?.rev || 'A') + '&R&8Page &P / &N'
      }
    });
    if (opts.tab) ws.properties.tabColor = { argb: opts.tab };
    return ws;
  }

  function paintBanner(ws, title, sub, span, backLinkSheet) {
    ws.mergeCells(1, 1, 1, span);
    const r1 = ws.getRow(1);
    r1.height = 30;
    for (let c = 1; c <= span; c++) {
      const cell = r1.getCell(c);
      cell.fill = xFill(EX.navy);
    }
    const t = ws.getCell(1, 1);
    t.value = '  ' + title;
    t.font = xFont({ size: 14, bold: true, color: { argb: 'FFFFFFFF' } });
    t.alignment = { vertical: 'middle', horizontal: 'left' };

    ws.getRow(2).height = 20;
    if (backLinkSheet && span >= 3) {
      ws.mergeCells(2, 1, 2, span - 1);
      const bk = ws.getCell(2, span);
      bk.value = { text: '← 返回匯總', hyperlink: "#'" + backLinkSheet + "'!A1" };
      bk.font = xFont({ size: 9, bold: true, color: { argb: EX.blueDark }, underline: true });
      bk.alignment = { vertical: 'middle', horizontal: 'right' };
      bk.fill = xFill(EX.sectionBg);
    } else {
      ws.mergeCells(2, 1, 2, span);
    }
    const s = ws.getCell(2, 1);
    s.value = '  ' + (sub || '');
    s.font = xFont({ size: 9.5, color: { argb: EX.inkSoft } });
    s.alignment = { vertical: 'middle', horizontal: 'left' };
    for (let c = 1; c <= span; c++) {
      ws.getCell(2, c).fill = xFill(EX.sectionBg);
      ws.getCell(2, c).border = { bottom: { style: 'thin', color: { argb: EX.line } } };
    }
    ws.getRow(3).height = 8;
  }

  function paintHeaderRow(ws, rowNo, labels, widths) {
    const row = ws.getRow(rowNo);
    labels.forEach((lbl, i) => {
      const cell = row.getCell(i + 1);
      cell.value = lbl;
      cell.font = xFont({ bold: true, color: { argb: 'FFFFFFFF' }, size: 9.5 });
      cell.fill = xFill(EX.navySoft);
      cell.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'center', wrapText: true, indent: i === 0 ? 1 : 0 };
      cell.border = {
        top: { style: 'thin', color: { argb: EX.navy } },
        bottom: { style: 'medium', color: { argb: EX.blue } },
        right: { style: 'hair', color: { argb: 'FF475569' } }
      };
    });
    row.height = 32;
    if (widths) widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  }

  function paintStatus(cell, status) {
    const map = {
      OK: [EX.ok, EX.okFill],
      WARN: [EX.warn, EX.warnFill],
      FAIL: [EX.fail, EX.failFill],
      INFO: [EX.info, EX.infoFill]
    };
    const [fg, bg] = map[status] || [EX.inkSoft, 'FFFFFFFF'];
    cell.value = status;
    cell.font = xFont({ bold: true, color: { argb: fg }, size: 9.5 });
    cell.fill = xFill(bg);
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = xBorderAll(EX.lineSoft);
  }

  const ISO_TABLE = {
    '1': ['Class 1',  '≥0.1µm ≤ 10 /m³',              'UDF',  '600–900', '≥ 95%', '+45~60 Pa'],
    '2': ['Class 2',  '≥0.1µm ≤ 100 · ≥0.3µm ≤ 10',    'UDF',  '500–750', '≥ 90%', '+45~60 Pa'],
    '3': ['Class 3',  '≥0.5µm ≤ 35 · ≥0.3µm ≤ 102',    'UDF',  '450–600', '≥ 90%', '+40~50 Pa'],
    '4': ['Class 4',  '≥0.5µm ≤ 352 · ≥0.3µm ≤ 1,020', 'UDF',  '360–540', '≥ 85%', '+35~45 Pa'],
    '5': ['Class 5',  '≥0.5µm ≤ 3,520 (Class 100)',    'UDF',  '240–480', '≥ 80%', '+30~45 Pa'],
    '6': ['Class 6',  '≥0.5µm ≤ 35,200 (Class 1k)',    'UDF/N','70–160',  '≥ 40%', '+20~30 Pa'],
    '7': ['Class 7',  '≥0.5µm ≤ 352,000 (Class 10k)',  'NUDF', '30–70',   '≥ 15%', '+15~20 Pa'],
    '8': ['Class 8',  '≥0.5µm ≤ 3,520,000 (100k)',     'NUDF', '10–25',   '≥ 5%',  '+10~15 Pa'],
    '9': ['Class 9',  '≥0.5µm ≤ 35,200,000 (支援區)',  'NUDF', '6–15',    '≥ 3%',  '+5~10 Pa']
  };

  window.buildStyledWorkbook = async function () {
    const meta = project.meta || {};
    const basis = project.basis || DESIGN_DEFAULTS;
    const factor = num(basis.mauSafety, 1.20);
    const today = meta.date || new Date().toISOString().slice(0, 10);
    const wb = new ExcelJS.Workbook();
    wb.creator = meta.engineer || 'Cleanroom Master Pro v10';
    wb.created = new Date();

    const chaseV = 3.5;
    const chaseEff = 0.85;
    const rooms = project.rooms.map((r, i) => {
      const c = calcRoom(r);
      const mc = calcMAUCoilLoad(c.mau, basis, r);
      const lv = calcMAULeaving(r, basis, c.mau, basis.pressure_kPa);
      const chk = evaluateRoomChecks(r, basis, c);
      const chaseGross = ((c.totalFlow || 0) / (3600 * chaseV)) / chaseEff;
      return { r, c, mc, lv, chk, chaseGross, idx: i };
    });

    const roomSheetName = (r, i) => {
      const clean = r.name.replace(/[\\/*?:[\]]/g, '_');
      return (/^\d/.test(clean) ? clean : String(i + 1).padStart(2, '0') + ' ' + clean).slice(0, 31);
    };

    const totArea = rooms.reduce((s, x) => s + num(x.r.area, 0), 0);
    const totFlow = rooms.reduce((s, x) => s + (x.c.totalFlow || 0), 0);
    const totDccRT = rooms.reduce((s, x) => s + ((x.c.dccTotal || 0) / 3.51685), 0);
    const totMauRT = rooms.reduce((s, x) => s + (x.mc.hasOA ? (x.mc.q_mau_coil_rt || 0) : 0), 0);
    const totChase = rooms.reduce((s, x) => s + x.chaseGross, 0);

    /* ===== 1. COVER SHEET ===== */
    {
      const ws = createSheet(wb, '封面 Cover', { tab: EX.navy });
      ws.getColumn(1).width = 3;
      ws.getColumn(2).width = 24;
      ws.getColumn(3).width = 22;
      ws.getColumn(4).width = 22;
      ws.getColumn(5).width = 26;
      ws.getColumn(6).width = 3;

      ws.getRow(1).height = 10;
      ws.mergeCells('B2:E2');
      ws.getRow(2).height = 38;
      for (let c = 2; c <= 5; c++) ws.getCell(2, c).fill = xFill(EX.navy);
      const ct = ws.getCell('B2');
      ct.value = '  ' + (meta.projectName || '無塵室空調工程計算書');
      ct.font = xFont({ size: 16, bold: true, color: { argb: 'FFFFFFFF' } });
      ct.alignment = { vertical: 'middle', horizontal: 'left' };

      ws.mergeCells('B3:E3');
      ws.getRow(3).height = 24;
      for (let c = 2; c <= 5; c++) {
        ws.getCell(3, c).fill = xFill(EX.sectionBg);
        ws.getCell(3, c).border = { bottom: { style: 'medium', color: { argb: EX.blue } } };
      }
      const cs = ws.getCell('B3');
      cs.value = '  無塵室熱流動力與空調負荷計算書 · Cleanroom HVAC Engineering Calculation Book';
      cs.font = xFont({ size: 10, bold: true, color: { argb: EX.inkSoft } });
      cs.alignment = { vertical: 'middle', horizontal: 'left' };

      // 4-Card Executive Plant KPI Strip (Rows 5-6)
      ws.getRow(4).height = 10;
      ws.getRow(5).height = 18;
      ws.getRow(6).height = 26;
      const kpis = [
        ['潔淨室總面積', totArea, '#,##0.0 "m²"'],
        ['全廠總循環風量', totFlow, '#,##0 "CMH"'],
        ['全廠總冷卻能力 (DCC+MAU)', totDccRT + totMauRT, '#,##0.0 "RT"'],
        ['全場回風道建議留設 (@3.5 m/s)', totChase, '#,##0.0 "m²"']
      ];
      kpis.forEach(([lbl, val, numFmt], idx) => {
        const col = 2 + idx;
        const cTop = ws.getCell(5, col);
        const cVal = ws.getCell(6, col);
        cTop.value = lbl;
        cTop.font = xFont({ size: 8.5, bold: true, color: { argb: EX.mute } });
        cTop.fill = xFill(EX.zebra);
        cTop.alignment = { horizontal: 'center', vertical: 'middle' };
        cTop.border = { top: { style: 'thin', color: { argb: EX.line } }, left: { style: 'thin', color: { argb: EX.line } }, right: { style: 'thin', color: { argb: EX.line } } };

        cVal.value = val;
        cVal.numFmt = numFmt;
        cVal.font = xFont({ size: 13, bold: true, color: { argb: EX.blueDark } });
        cVal.fill = xFill(EX.blueSoft);
        cVal.alignment = { horizontal: 'center', vertical: 'middle' };
        cVal.border = { bottom: { style: 'medium', color: { argb: EX.blue } }, left: { style: 'thin', color: { argb: EX.line } }, right: { style: 'thin', color: { argb: EX.line } } };
      });

      // Title Block
      ws.getRow(7).height = 12;
      const tb = [
        ['專案名稱 Project', meta.projectName],
        ['專案案號 Project No.', meta.projectNo],
        ['文件編號 Doc No.', meta.docNo],
        ['版次 Revision', 'Rev ' + (meta.rev || 'A')],
        ['業主 Client', meta.client],
        ['計算 Prepared by', meta.engineer],
        ['審核 Checked by', meta.checker],
        ['日期 Date', today],
        ['設計標準 Standards', 'ISO 14644-1:2015 / -3 / -4 · ASHRAE Fundamentals']
      ];
      tb.forEach(([k, v], i) => {
        const rr = 8 + i;
        ws.getRow(rr).height = 22;
        ws.mergeCells(rr, 3, rr, 5);
        const a = ws.getCell(rr, 2), b = ws.getCell(rr, 3);
        a.value = k; b.value = v || '—';
        a.font = xFont({ size: 9.5, bold: true, color: { argb: EX.inkSoft } });
        a.fill = xFill(EX.zebra);
        a.alignment = { vertical: 'middle', indent: 1 };
        b.font = xFont({ bold: i < 3, size: 10 });
        b.alignment = { vertical: 'middle', indent: 1 };
        for (let cc = 2; cc <= 5; cc++) ws.getCell(rr, cc).border = xBorderAll(EX.lineSoft);
      });

      // Legend
      let rr = 8 + tb.length + 1;
      ws.getRow(rr).height = 22;
      ws.mergeCells(rr, 2, rr, 5);
      ws.getCell(rr, 2).value = '工程圖說與色彩標示說明 Legend';
      ws.getCell(rr, 2).font = xFont({ bold: true, size: 10.5 });
      const legend = [
        ['藍字 · 淺藍底', '工程師輸入參數 Input（可調整基準或單房數值）', EX.blueDark, EX.blueSoft],
        ['黑字 · 白底', '系統計算結果 / Excel =SUM() 動態彙總公式', EX.ink, 'FFFFFFFF'],
        ['OK', '完全符合 ISO 14644 / ASHRAE 檢核準則', EX.ok, EX.okFill],
        ['WARN', '數值緊繃或建議調整（如過量或 Approach 邊緣）', EX.warn, EX.warnFill],
        ['FAIL', '不符合設計準則（如乾盤管結露風險，須修正）', EX.fail, EX.failFill]
      ];
      legend.forEach(([tag, desc, fg, bg], i) => {
        const rowN = rr + 1 + i;
        ws.getRow(rowN).height = 21;
        ws.mergeCells(rowN, 3, rowN, 5);
        const a = ws.getCell(rowN, 2), b = ws.getCell(rowN, 3);
        a.value = tag;
        a.font = xFont({ bold: true, size: 9.5, color: { argb: fg } });
        a.fill = xFill(bg);
        a.alignment = { horizontal: 'center', vertical: 'middle' };
        b.value = desc;
        b.font = xFont({ size: 9.5, color: { argb: EX.inkSoft } });
        b.alignment = { vertical: 'middle', indent: 1 };
        for (let cc = 2; cc <= 5; cc++) ws.getCell(rowN, cc).border = xBorderAll(EX.lineSoft);
      });

      // Hyperlinked Sheet Directory
      rr += legend.length + 2;
      ws.getRow(rr).height = 22;
      ws.mergeCells(rr, 2, rr, 5);
      ws.getCell(rr, 2).value = '工作表索引 Table of Contents（點擊直接跳轉）';
      ws.getCell(rr, 2).font = xFont({ bold: true, size: 10.5 });

      const dir = [
        ['設計基準 Basis', '全場物性、外氣、固定中溫冰水及 ISO 14644-1:2015 等級規範表'],
        ['全廠匯總 Summary', '依分區小計循環風量、回風道面積、DCC/MAU 冷量與排氣新風（含 SUM 公式）'],
        ['檢核總表 Checks', '全廠各房間 DCC、露點裕度、回風與 FFU 工程檢核判定表'],
        ...rooms.map(({ r }, i) => [roomSheetName(r, i), '房間明細計算 · ISO 14644-1 Class ' + r.isoGrade + ' · ' + (r.flowRegime || 'NUDF')])
      ];
      dir.forEach(([sname, sdesc], i) => {
        const rowN = rr + 1 + i;
        ws.getRow(rowN).height = 21;
        ws.mergeCells(rowN, 3, rowN, 5);
        const a = ws.getCell(rowN, 2), b = ws.getCell(rowN, 3);
        a.value = { text: sname, hyperlink: "#'" + sname + "'!A1" };
        a.font = xFont({ bold: true, color: { argb: EX.blueDark }, underline: true, size: 9.5 });
        a.alignment = { vertical: 'middle', indent: 1 };
        b.value = sdesc;
        b.font = xFont({ color: { argb: EX.inkSoft }, size: 9.5 });
        b.alignment = { vertical: 'middle', indent: 1 };
        for (let cc = 2; cc <= 5; cc++) {
          ws.getCell(rowN, cc).border = xBorderAll(EX.lineSoft);
          if (i % 2) ws.getCell(rowN, cc).fill = xFill(EX.zebra);
        }
      });
    }

    /* ===== 2. DESIGN BASIS + ISO 14644-1:2015 TABLE ===== */
    {
      const ws = createSheet(wb, '設計基準 Basis', { tab: 'FF475569', freeze: 4 });
      paintBanner(ws, '全場設計基準 Design Basis', '全廠共用物性、固定水系統參數與 ISO 14644-1:2015 / -4 基準表', 6, '全廠匯總 Summary');
      paintHeaderRow(ws, 4, ['項目', '數值', '單位', '說明 / 依據', '規範 / 參考範圍', '備註'], [34, 14, 11, 30, 22, 16]);
      const v = x => (x == null || x === '' ? null : Number(x));
      const groups = [
        ['大氣環境與外氣設計條件', [
          ['廠區海拔高度', v(basis.altitude_m), 'm', '廠址地表海拔', '0 ~ 3,000 m', '', true],
          ['大氣壓力', Number(num(basis.pressure_kPa, 101.325).toFixed(2)), 'kPa', 'ASHRAE 標準大氣公式', '101.325 kPa (@海平面)', '', false],
          ['外氣夏季乾球 OA DB', v(basis.oa?.db), '°C', '外氣設計條件（MAU 負荷）', '依當地極端氣象', '', true],
          ['外氣夏季濕球 OA WB', v(basis.oa?.wb), '°C', '外氣設計條件（MAU 除濕）', '依當地極端氣象', '', true]
        ]],
        ['全廠室內與固定水系統基準', [
          ['標準室溫', num(basis.room?.t, 23), '°C', '未自訂時繼承', '22 ~ 24 °C', '', true],
          ['標準相對濕度', num(basis.room?.rh, 45), '%', '未自訂時繼承', '40 ~ 55 %RH', '', true],
          ['溫濕度控制公差', '±' + num(basis.room?.tTol, 1) + ' °C / ±' + num(basis.room?.rhTol, 5) + '%', '', '最嚴露點以此公差計算', 'SEMI S8', '', false],
          ['中溫冰水 MT CHWS / CHWR', (basis.chw?.mt?.s ?? 13) + ' / ' + (basis.chw?.mt?.r ?? 18), '°C', 'DCC 乾盤管固定系統水溫', '防結露須 > 上限露點', '全廠固定', true],
          ['低溫冰水 LT CHWS / CHWR', (basis.chw?.lt?.s ?? 6) + ' / ' + (basis.chw?.lt?.r ?? 12), '°C', 'MAU 外氣深冷除濕盤管', '除濕再熱用', '', true],
          ['製程冷卻水 PCWS / PCWR', (basis.pcw?.s ?? 18) + ' / ' + (basis.pcw?.r ?? 23), '°C', '製程機台水冷散熱', '由 PCW 帶走顯熱', '', true]
        ]],
        ['物性、係數與工程檢核準則', [
          ['空氣密度 ρ / 比熱 cp', num(basis.air?.rho, 1.2) + ' / ' + num(basis.air?.cp, 1.005), 'kg/m³·kJ', '顯熱計算 Q = ρ·cp·V·ΔT', '標準 1.20 / 1.005', '', false],
          ['MAU 安全係數', factor, '×', '設計新風 = 淨新風 × 係數', '1.15 ~ 1.25×', '', true],
          ['盤管溫降 ΔT_coil / Approach', '≤ ' + num(basis.criteria?.dtCoilMax ?? CRITERIA.dtCoilMax, 4) + ' / ≥ ' + num(basis.criteria?.approachMin ?? CRITERIA.approachMin, 3), 'K', 'T_coil,lv − CHWS', 'ΔT ≤ 4 · App ≥ 3', '', false],
          ['露點安全裕度下限', num(basis.criteria?.dpMargin ?? CRITERIA.dpMargin, 1.5), 'K', 'CHWS − 公差上限露點', '≥ 1.5 °C', '', false],
          ['回風道 (Return Chase) 預設風速', chaseV.toFixed(1) + ' m/s (有效 85%)', 'm/s', '扣除柱位/DCC/管線後斷面', '建議 ≤ 4.0 m/s', '', false]
        ]]
      ];

      let rr = 5;
      groups.forEach(([g, items]) => {
        ws.mergeCells(rr, 1, rr, 6);
        const gc = ws.getCell(rr, 1);
        gc.value = '  ' + g;
        gc.font = xFont({ bold: true, size: 10, color: { argb: EX.navy } });
        for (let c = 1; c <= 6; c++) {
          ws.getCell(rr, c).fill = xFill(EX.sectionBg);
          ws.getCell(rr, c).border = { left: c === 1 ? { style: 'medium', color: { argb: EX.blue } } : undefined, bottom: { style: 'thin', color: { argb: EX.line } } };
        }
        ws.getRow(rr).height = 24;
        rr++;
        items.forEach(([k, val, unit, note, refTxt, rmrk, isIn], idx) => {
          const row = ws.getRow(rr);
          row.values = [k, val == null ? '—' : val, unit, note, refTxt, rmrk];
          row.height = 22;
          row.getCell(1).font = xFont({ size: 9.5 });
          row.getCell(1).alignment = { vertical: 'middle', indent: 1 };
          const vc = row.getCell(2);
          vc.alignment = { horizontal: 'right', vertical: 'middle' };
          vc.font = xFont(isIn ? { color: { argb: EX.blueDark }, bold: true } : { bold: true });
          if (isIn) vc.fill = xFill(EX.blueSoft);
          row.getCell(3).font = xFont({ color: { argb: EX.mute }, size: 9 });
          row.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
          row.getCell(4).font = xFont({ color: { argb: EX.inkSoft }, size: 9 });
          row.getCell(4).alignment = { vertical: 'middle' };
          row.getCell(5).font = xFont({ color: { argb: EX.inkSoft }, size: 9 });
          row.getCell(5).alignment = { vertical: 'middle' };
          row.getCell(6).font = xFont({ color: { argb: EX.teal }, bold: true, size: 9 });
          row.getCell(6).alignment = { horizontal: 'center', vertical: 'middle' };
          for (let c = 1; c <= 6; c++) {
            if (!isIn && idx % 2) row.getCell(c).fill = xFill(EX.zebra);
            row.getCell(c).border = { bottom: { style: 'hair', color: { argb: EX.lineSoft } } };
          }
          rr++;
        });
        rr++;
      });

      // Append ISO 14644-1:2015 Table 1 Reference Matrix
      ws.mergeCells(rr, 1, rr, 6);
      ws.getCell(rr, 1).value = '  ISO 14644-1:2015 (Class 1–9) 微粒標準與 ISO 14644-4 設計指引';
      ws.getCell(rr, 1).font = xFont({ bold: true, size: 10, color: { argb: EX.navy } });
      for (let c = 1; c <= 6; c++) {
        ws.getCell(rr, c).fill = xFill(EX.blueMid);
        ws.getCell(rr, c).border = { left: c === 1 ? { style: 'medium', color: { argb: EX.blue } } : undefined, bottom: { style: 'thin', color: { argb: EX.blue } } };
      }
      ws.getRow(rr).height = 24;
      rr++;
      const isoHdr = ws.getRow(rr);
      ['潔淨等級', '標準氣流', '建議換氣次數 (1/h)', 'FFU 天花覆蓋率', 'ISO 14644-1 微粒上限', '建議正壓差'].forEach((h, i) => {
        const cc = isoHdr.getCell(i + 1);
        cc.value = h;
        cc.font = xFont({ bold: true, size: 9, color: { argb: 'FFFFFFFF' } });
        cc.fill = xFill(EX.navySoft);
        cc.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'center', indent: i === 0 ? 1 : 0 };
      });
      isoHdr.height = 24;
      rr++;
      Object.keys(ISO_TABLE).forEach((g, idx) => {
        const [cls, lim, reg, achR, covR, dpR] = ISO_TABLE[g];
        const row = ws.getRow(rr);
        row.values = ['ISO ' + cls, reg, achR, covR, lim, dpR];
        row.height = 21;
        row.eachCell((cc, j) => {
          cc.font = xFont({ size: 9, bold: j === 1 });
          cc.alignment = { vertical: 'middle', horizontal: j === 1 ? 'left' : 'center', indent: j === 1 ? 1 : 0 };
          if (idx % 2) cc.fill = xFill(EX.zebra);
          cc.border = { bottom: { style: 'hair', color: { argb: EX.lineSoft } } };
        });
        rr++;
      });
    }

    /* ===== 3. PLANT SUMMARY (LIVE =SUM FORMULAS) ===== */
    {
      const ws = createSheet(wb, '全廠匯總 Summary', { tab: EX.blue, landscape: true, freeze: 4 });
      paintBanner(ws, '全廠系統負載匯總 Plant Summary', 'MAU 安全係數 ' + factor.toFixed(2) + '× · 回風道風速基準 3.5 m/s (85% 有效率) · 小計與總計均採 Excel 公式動態加總', 18);
      const hdr = [
        '房間名稱', '等級', '流型', '面積\nm²', '循環風量\nCMH', 'ACH\n1/h', 'FFU\n台',
        '回風道毛面積\nm²', '顯熱\nkW', 'DCC 冷量\nkW', 'DCC\nRT', '冰水\nLPM', 'PCW\nkW',
        '排氣\nCMH', '正壓洩漏\nCMH', 'MAU 設計\nCMH', 'MAU 冷量\nkW', '檢核'
      ];
      const widths = [27, 9, 7, 9, 12, 8, 7, 12, 9, 10, 8, 9, 9, 10, 10, 11, 10, 8];
      paintHeaderRow(ws, 4, hdr, widths);

      const fmts = [null, null, null, '#,##0.0', '#,##0', '0.0', '#,##0', '#,##0.0', '#,##0.0', '#,##0.0', '0.0', '#,##0', '#,##0.0', '#,##0', '#,##0', '#,##0', '#,##0.0', null];
      const sumCols = [4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
      const groups = {};
      rooms.forEach(o => { const g = o.r.group || '未分區'; (groups[g] = groups[g] || []).push(o); });

      let rr = 5;
      const subtotalRows = [];
      const grandNums = {};

      Object.keys(groups).forEach(g => {
        ws.mergeCells(rr, 1, rr, hdr.length);
        const gc = ws.getCell(rr, 1);
        gc.value = '  分區 · ' + g;
        gc.font = xFont({ bold: true, size: 10, color: { argb: EX.navy } });
        gc.alignment = { vertical: 'middle' };
        for (let c = 1; c <= hdr.length; c++) {
          ws.getCell(rr, c).fill = xFill(EX.sectionBg);
          ws.getCell(rr, c).border = { top: { style: 'thin', color: { argb: EX.line } }, bottom: { style: 'thin', color: { argb: EX.line } } };
        }
        ws.getRow(rr).height = 22;
        rr++;

        const startRow = rr;
        const subNums = {};
        groups[g].forEach(({ r, c, mc, chk, chaseGross, idx }, k) => {
          const st = chk.some(x => x.status === 'FAIL') ? 'FAIL' : (chk.some(x => x.status === 'WARN') ? 'WARN' : 'OK');
          const sname = roomSheetName(r, idx);
          const vals = [
            r.name, 'ISO ' + r.isoGrade, r.flowRegime || 'NUDF',
            num(r.area, 0), c.totalFlow, c.ach, num(r.ffu?.qty ?? r.ffuQty, 0),
            chaseGross, c.totalHeat, c.dccTotal, c.dccTotal / 3.51685,
            c.chw_LPM, c.toolHeatPCW || 0, c.toolExhaust, c.baseExhaust,
            c.mau * factor, mc.hasOA ? mc.q_mau_coil_kw : null, st
          ];
          const row = ws.getRow(rr);
          row.height = 22;
          vals.forEach((v, i) => {
            const cc = row.getCell(i + 1);
            if (i === 0) {
              cc.value = { text: v, hyperlink: "#'" + sname + "'!A1" };
              cc.font = xFont({ color: { argb: EX.blueDark }, underline: true, size: 9.5 });
              cc.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
            } else if (i === 17) {
              paintStatus(cc, v);
              return;
            } else {
              cc.value = v == null ? '—' : v;
              if (fmts[i] && typeof v === 'number') cc.numFmt = fmts[i];
              cc.font = xFont({ size: 9.5 });
              cc.alignment = { horizontal: i < 3 ? 'center' : 'right', vertical: 'middle' };
            }
            if (k % 2) cc.fill = xFill(EX.zebra);
            cc.border = { bottom: { style: 'hair', color: { argb: EX.lineSoft } } };
          });
          sumCols.forEach(ci => {
            const v = vals[ci - 1];
            if (typeof v === 'number') {
              subNums[ci] = (subNums[ci] || 0) + v;
              grandNums[ci] = (grandNums[ci] || 0) + v;
            }
          });
          rr++;
        });
        const endRow = rr - 1;

        // Zone Subtotal row with Excel =SUM formulas
        const sRow = ws.getRow(rr);
        sRow.height = 22;
        sRow.getCell(1).value = '小計 · ' + g + ' (' + groups[g].length + ' 房)';
        sumCols.forEach(ci => {
          const lettr = colLetter(ci);
          const cc = sRow.getCell(ci);
          cc.value = ci === 11
            ? { formula: colLetter(10) + rr + '/3.51685', result: (subNums[10] || 0) / 3.51685 }
            : { formula: 'SUM(' + lettr + startRow + ':' + lettr + endRow + ')', result: subNums[ci] || 0 };
          cc.numFmt = fmts[ci - 1];
        });
        for (let i = 1; i <= hdr.length; i++) {
          const cc = sRow.getCell(i);
          cc.font = xFont({ bold: true, size: 9.5, color: { argb: EX.navy } });
          cc.fill = xFill('FFE2E8F0');
          cc.alignment = { horizontal: i === 1 ? 'left' : (i < 4 ? 'center' : 'right'), vertical: 'middle', indent: i === 1 ? 1 : 0 };
          cc.border = { top: { style: 'thin', color: { argb: EX.line } }, bottom: { style: 'thin', color: { argb: EX.line } } };
        }
        subtotalRows.push(rr);
        rr += 2;
      });

      // Grand Total row referencing subtotal rows
      const gRow = ws.getRow(rr);
      gRow.height = 26;
      gRow.getCell(1).value = '全廠總計 Grand Total（共 ' + rooms.length + ' 間）';
      sumCols.forEach(ci => {
        const lettr = colLetter(ci);
        const refs = subtotalRows.map(sr => lettr + sr).join(',');
        const cc = gRow.getCell(ci);
        cc.value = ci === 11
          ? { formula: colLetter(10) + rr + '/3.51685', result: (grandNums[10] || 0) / 3.51685 }
          : (refs ? { formula: 'SUM(' + refs + ')', result: grandNums[ci] || 0 } : (grandNums[ci] || 0));
        cc.numFmt = fmts[ci - 1];
      });
      for (let i = 1; i <= hdr.length; i++) {
        const cc = gRow.getCell(i);
        cc.font = xFont({ bold: true, size: 10, color: { argb: EX.navy } });
        cc.fill = xFill(EX.blueMid);
        cc.alignment = { horizontal: i === 1 ? 'left' : (i < 4 ? 'center' : 'right'), vertical: 'middle', indent: i === 1 ? 1 : 0 };
        cc.border = { top: { style: 'medium', color: { argb: EX.blue } }, bottom: { style: 'double', color: { argb: EX.blue } } };
      }
      ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: hdr.length } };
    }

    /* ===== 4. ENGINEERING CHECKS ===== */
    {
      let okN = 0, warnN = 0, failN = 0;
      rooms.forEach(({ chk }) => chk.forEach(x => {
        if (x.status === 'OK') okN++;
        else if (x.status === 'WARN') warnN++;
        else if (x.status === 'FAIL') failN++;
      }));
      const ws = createSheet(wb, '檢核總表 Checks', { tab: EX.ok, landscape: true, freeze: 4 });
      paintBanner(ws, '工程檢核總表 Engineering Checks', '共 ' + (okN + warnN + failN) + ' 項檢核：' + okN + ' OK · ' + warnN + ' WARN · ' + failN + ' FAIL', 6, '全廠匯總 Summary');
      const widths = [25, 25, 17, 22, 10, 52];
      paintHeaderRow(ws, 4, ['房間名稱', '檢核項目', '計算值', '設計準則', '判定', '工程依據'], widths);

      let rr = 5, n = 0;
      rooms.forEach(({ r, chk }) => {
        chk.forEach(item => {
          const row = ws.getRow(rr);
          row.values = [r.name, item.item, item.valStr, item.critStr, '', item.basisStr];
          row.height = Math.max(calcWrapHeight(item.basisStr, widths[5], 22), calcWrapHeight(r.name, widths[0], 22));
          paintStatus(row.getCell(5), item.status);
          [1, 2, 3, 4, 6].forEach(i => {
            const cc = row.getCell(i);
            cc.font = xFont({ size: 9.5, bold: i === 2, color: { argb: i === 6 ? EX.inkSoft : EX.ink } });
            cc.alignment = { vertical: 'middle', horizontal: i === 3 ? 'right' : 'left', wrapText: true, indent: i === 1 ? 1 : 0 };
            if (n % 2) cc.fill = xFill(EX.zebra);
            cc.border = { bottom: { style: 'hair', color: { argb: EX.lineSoft } } };
          });
          rr++; n++;
        });
      });
      ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: 6 } };
    }

    /* ===== 5. INDIVIDUAL ROOM SHEETS ===== */
    rooms.forEach(({ r, c, mc, lv, chaseGross, idx }) => {
      const ws = createSheet(wb, roomSheetName(r, idx), { tab: EX.teal, freeze: 5 });
      const lay = typeof roomLayout === 'function' ? roomLayout(r) : { ret: 'floor', sides: 'one', dcc: 'chase' };
      const grade = String(r.isoGrade || '7');
      const isoInfo = ISO_TABLE[grade];
      const subTxt = (r.group ? r.group + ' · ' : '') + 'ISO 14644-1 Class ' + grade + ' · ' + (r.flowRegime || 'NUDF') +
        ' · ' + (RET_TYPES?.[lay.ret]?.label || '') + (lay.ret !== 'ceiling' ? (lay.sides === 'both' ? '（雙側）' : '（單側）') : '') +
        ' · DCC 於' + (DCC_LOCS?.[lay.dcc] || '');
      paintBanner(ws, r.name, subTxt, 5, '全廠匯總 Summary');

      const widths = [32, 16, 10, 8, 54];
      paintHeaderRow(ws, 5, ['工程參數', '數值', '單位', '性質', '公式 / 工程依據'], widths);

      const quick = (r.heat?.mode || r.heatMode) === 'quick';
      const I = (k, v, u, f, nfmt) => [k, v, u, '輸入', f, nfmt];
      const C = (k, v, u, f, nfmt) => [k, v, u, '計算', f, nfmt];

      // Recommended standard grille & chase
      const gW = lay.ret === 'floor' ? 0.6 : 1.2;
      const gH = lay.ret === 'floor' ? 0.6 : 0.6;
      const gLabel = lay.ret === 'floor' ? '600×600 mm 開孔地板' : '1200×600 mm 迴風格柵';
      const gSingleFlow = gW * gH * (c.retVlim || 1.5) * 3600;
      const gMinQty = gSingleFlow > 0 ? Math.max(1, Math.ceil((c.totalFlow || 0) / gSingleFlow)) : 0;

      // DCC pre/post air temperatures
      const rho = num(basis?.air?.rho, 1.20);
      const cp = num(basis?.air?.cp, 1.005);
      const vDcc = c.dccTotalAirflow || 0;
      const tOut = c.tReturn - (c.dtCoil || 0);
      const exhPlusLeak = (c.toolExhaust || 0) + (c.baseExhaust || 0);
      const govOA = exhPlusLeak >= (c.peopleOA || 0) ? '製程排氣+正壓洩漏主導' : '人員衛生新風主導';

      const sections = [
        ['01 空間尺寸', [
          I('房間面積', num(r.area, 0), 'm²', 'ISO 14644-1 計算空間', '#,##0.0'),
          I('天花板淨高', num(r.height, 0), 'm', '', '0.0'),
          C('空間淨體積', c.vol, 'm³', 'V = A × H', '#,##0.0')
        ]],
        ['02 室內設計條件', [
          I('回風溫度 (室內)', c.tReturn, '°C', '回風即室內設計溫度', '0.0'),
          I('相對濕度', num(r.env?.rh ?? r.rh, 45), '%', '控制公差 ±' + c.tTol + ' °C / ±' + c.rhTol + ' %RH', '0.0'),
          I('送風設定溫度', num(r.env?.tSupplySet ?? r.tempOut, 21.5), '°C', '', '0.0'),
          C('室內露點', c.dp, '°C', 'Magnus 公式', '0.0'),
          C('公差上限露點', c.dpMax, '°C', '@ (' + (c.tReturn + c.tTol).toFixed(1) + ' °C, ' + Math.min(99, num(r.env?.rh ?? r.rh, 45) + c.rhTol) + ' %RH)', '0.0'),
          C('室內含濕量', c.psy.W_g, 'g/kg', 'W = 0.622·Pw / (P − Pw)', '0.00'),
          C('實際混風送風溫度', c.t_supply_calc, '°C', 'T_sa = T_ra − Q_s / (ρ·cp·V_ffu)', '0.00')
        ]],
        ['03 室內熱負荷', quick ? [
          I('單位面積顯熱（初估）', num(r.heat?.quickDensity, 0.3), 'kW/m²', '含機台・FFU・人員・照明', '0.00'),
          C('總顯熱負荷', c.totalHeat, 'kW', 'Q = A × q', '#,##0.0'),
          I('常駐人員', num(r.people?.count, 0), '人', '', '#,##0'),
          C('總潛熱負荷', c.latentTotal || 0, 'kW', '人員 + 製程 → 由 MAU 承擔', '0.00')
        ] : [
          I('背景熱密度', num(r.heat?.bgDensity ?? r.unitHeat, 0.15), 'kW/m²', '照明・建築外殼熱傳', '0.00'),
          I('常駐人員', num(r.people?.count, 0), '人', '', '#,##0'),
          I('製程額外潛熱', num(r.heat?.latentExtra, 0), 'kW', '濕製程蒸發散濕等', '0.00'),
          C('FFU 風機散熱', c.ffuHeat, 'kW', 'Σ FFU 功耗入室顯熱', '#,##0.0'),
          C('機台空氣側顯熱', c.toolHeatAir, 'kW', 'Σ P × 同時係數 × 空氣分配比', '#,##0.0'),
          C('人員顯熱', c.peopleHeat || 0, 'kW', '人數 × ' + (num(basis.people?.sensiblePerPerson, 0.075) * 1000) + ' W/人', '0.00'),
          C('總顯熱負荷', c.totalHeat, 'kW', 'Q_s = Q_bg + Q_tool + Q_ffu + Q_people', '#,##0.0'),
          C('總潛熱負荷', c.latentTotal || 0, 'kW', '人員 + 製程 → 由 MAU 除濕承擔', '0.00')
        ]],
        ['04 FFU 配置（ISO 14644-1:2015 / -4）', [
          I('濾網有效面積', num(r.ffu?.size ?? r.ffuSize, 1.44), 'm²/台', isoInfo ? ('ISO Class ' + grade + ' 微粒：' + isoInfo[1]) : '自訂濾網面積', '0.00'),
          I('FFU 配置台數', num(r.ffu?.qty ?? r.ffuQty, 0), '台', '', '#,##0'),
          I('出風面風速', num(r.ffu?.v ?? r.ffuV, 0.4), 'm/s', '實務設計範圍 0.30–0.45 m/s', '0.00'),
          C('循環總風量', c.totalFlow, 'CMH', 'V = n × v × A_ffu × 3600（單台 ' + Math.round(c.singleFlow).toLocaleString() + ' CMH）', '#,##0'),
          C('每小時換氣次數', c.ach, '1/h', 'ACH = V / Vol' + (isoInfo ? ('（指引 ' + isoInfo[3] + '）') : ''), '0.0'),
          C('FFU 天花覆蓋率', c.coverage, '%', 'n × A_ffu / A_room' + (isoInfo ? ('（指引 ' + isoInfo[4] + '）') : ''), '0.0')
        ]],
        ['05 回風路徑、格柵與回風道截面積', [
          I('回風開口淨面積', c.retArea, 'm²', '', '0.0'),
          C('回風開口面風速', c.retFaceV, 'm/s', 'v = V / (3600 × A_ret)（上限 ' + c.retVlim.toFixed(1) + ' m/s）', '0.00'),
          C('最小開口面積', c.recReturnArea, 'm²', 'A_min = V / (3600 × v_max)', '0.0'),
          C('標準迴風格柵最少數量', gMinQty, '個', '以 ' + gLabel + ' 估算' + (lay.sides === 'both' ? '（雙側各 ≥ ' + Math.ceil(gMinQty / 2) + ' 個）' : ''), '#,##0'),
          C('回風道內部淨斷面', (c.totalFlow || 0) / (3600 * chaseV), 'm²', '以夾道目標風速 ' + chaseV.toFixed(1) + ' m/s 估算', '0.0'),
          C('建議留設回風道毛面積', chaseGross, 'm²', '含 85% 有效通風係數（佔本房 ' + (num(r.area, 0) > 0 ? ((chaseGross / num(r.area, 1)) * 100).toFixed(1) : '0.0') + '%）', '0.0')
        ]],
        ['06 乾盤管 DCC 與風側溫度驗算', [
          I('中溫冰水 CHWS', c.chws, '°C', '廠務系統固定供水溫度', '0.0'),
          C('DCC 過盤管風量', vDcc, 'CMH', '佔總循環風量 ' + (c.dccAirflowRatio || 0).toFixed(1) + '%', '#,##0'),
          C('進 DCC 前風溫 T_in', c.tReturn, '°C', '回風進入乾盤管前溫度', '0.00'),
          C('穿出 DCC 後風溫 T_out', vDcc > 0 ? tOut : c.tReturn, '°C', 'T_out = T_in − ΔT_coil（降溫 ' + c.dtCoil.toFixed(2) + ' °C）', '0.00'),
          C('混風後實際送風 T_SA', c.t_supply_calc, '°C', '盤管出風與旁通氣流混合', '0.00'),
          C('DCC 需冷負荷', c.dccTotal, 'kW', '驗算 ' + rho.toFixed(2) + '×' + cp.toFixed(3) + '×(V_dcc/3600)×ΔT_coil', '#,##0.0'),
          C('DCC 冷凍噸', c.dccTotal / 3.51685, 'RT', '1 RT = 3.51685 kW', '0.0'),
          C('Approach / 露點裕度', Number(c.approach.toFixed(1)), 'K', 'App ≥ 3.0 K；露點裕度 ' + c.dpMargin.toFixed(1) + ' K (≥ 1.5 K)', '0.0'),
          C('中溫冰水流量', c.chw_LPM, 'LPM', 'm = Q / (4.186 × ΔT_w)', '#,##0')
        ]],
        ['07 新風與正壓', [
          r.leak?.method === 'crack'
            ? I('縫隙法 ΔP / 等效面積', num(r.leak?.dp_Pa, 15) + ' Pa / ' + num(r.leak?.area_m2, 0.05) + ' m²', '', '孔口流 Q = 3600·0.65·A·√(2ΔP/ρ)', null)
            : I('正壓洩漏換氣次數', num(r.leak?.ach ?? r.mauTarget, 1.2), '1/h', '換氣次數法', '0.00'),
          C('正壓洩漏風量', c.baseExhaust, 'CMH', '', '#,##0'),
          C('製程機台總排氣', c.toolExhaust, 'CMH', 'Σ 排氣 × 數量 × 同時係數', '#,##0'),
          C('人員衛生新風', c.peopleOA || 0, 'CMH', '人數 × ' + num(basis.people?.oaPerPerson, 30) + ' CMH/人', '#,##0'),
          C('MAU 淨新風需求', c.mau, 'CMH', govOA + '（max(排氣+洩漏, 人員)）', '#,##0'),
          C('MAU 設計總風量', c.mau * factor, 'CMH', '× 安全係數 ' + factor.toFixed(2), '#,##0'),
          C('MAU 出風露點需求', lv.lvDp, '°C', lv.governs === 'latent' ? '由室內潛熱負荷決定' : '室內露點 − 控制裕度', '0.0'),
          C('MAU 盤管冷凍負荷', mc.hasOA ? mc.q_mau_coil_kw : null, 'kW', mc.hasOA ? 'ṁ × (h_OA − h_lv)' : '外氣條件未設定', '#,##0.0')
        ]]
      ];

      let rr = 6;
      sections.forEach(([title, items]) => {
        ws.mergeCells(rr, 1, rr, 5);
        const gc = ws.getCell(rr, 1);
        gc.value = '  ' + title;
        gc.font = xFont({ bold: true, size: 10, color: { argb: EX.navy } });
        gc.alignment = { vertical: 'middle' };
        for (let ccol = 1; ccol <= 5; ccol++) {
          ws.getCell(rr, ccol).fill = xFill(EX.sectionBg);
          ws.getCell(rr, ccol).border = { left: ccol === 1 ? { style: 'medium', color: { argb: EX.blue } } : undefined, bottom: { style: 'thin', color: { argb: EX.line } } };
        }
        ws.getRow(rr).height = 23;
        rr++;

        items.forEach(([k, v, u, kind, f, nfmt], kIdx) => {
          const row = ws.getRow(rr);
          const isIn = kind === '輸入';
          row.height = calcWrapHeight(f, widths[4], 21);
          row.getCell(1).value = k;
          row.getCell(1).font = xFont({ size: 9.5 });
          row.getCell(1).alignment = { vertical: 'middle', indent: 1 };

          const vc = row.getCell(2);
          vc.value = v == null ? '—' : (typeof v === 'number' ? Number(v.toFixed(3)) : v);
          if (typeof v === 'number' && nfmt) vc.numFmt = nfmt;
          vc.alignment = { horizontal: 'right', vertical: 'middle' };
          vc.font = xFont({ bold: true, size: 9.5, color: { argb: isIn ? EX.blueDark : EX.ink } });
          if (isIn) vc.fill = xFill(EX.blueSoft);

          row.getCell(3).value = u;
          row.getCell(3).font = xFont({ color: { argb: EX.mute }, size: 9 });
          row.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };

          row.getCell(4).value = kind;
          row.getCell(4).font = xFont({ size: 8.5, bold: isIn, color: { argb: isIn ? EX.blueDark : EX.mute } });
          row.getCell(4).alignment = { horizontal: 'center', vertical: 'middle' };

          row.getCell(5).value = f;
          row.getCell(5).font = xFont({ size: 9, color: { argb: EX.inkSoft } });
          row.getCell(5).alignment = { vertical: 'middle', wrapText: true };

          for (let j = 1; j <= 5; j++) {
            if (!isIn && kIdx % 2) row.getCell(j).fill = xFill(EX.zebra);
            row.getCell(j).border = { bottom: { style: 'hair', color: { argb: EX.lineSoft } } };
          }
          rr++;
        });
      });

      const tools = r.tools || [];
      if (tools.length) {
        rr++;
        ws.mergeCells(rr, 1, rr, 5);
        ws.getCell(rr, 1).value = '  08 製程機台熱負荷與排氣明細';
        ws.getCell(rr, 1).font = xFont({ bold: true, size: 10, color: { argb: EX.navy } });
        ws.getCell(rr, 1).alignment = { vertical: 'middle' };
        for (let ccol = 1; ccol <= 5; ccol++) {
          ws.getCell(rr, ccol).fill = xFill(EX.sectionBg);
          ws.getCell(rr, ccol).border = { left: ccol === 1 ? { style: 'medium', color: { argb: EX.blue } } : undefined, bottom: { style: 'thin', color: { argb: EX.line } } };
        }
        ws.getRow(rr).height = 23;
        rr++;

        const tr = ws.getRow(rr);
        ['機台名稱', '發熱 kW × 數量', '熱分配 空/PCW/排', '排氣類別', '空氣 kW · PCW kW · 排氣 CMH'].forEach((th, idx) => {
          const cc = tr.getCell(idx + 1);
          cc.value = th;
          cc.font = xFont({ bold: true, size: 9, color: { argb: 'FFFFFFFF' } });
          cc.fill = xFill(EX.navySoft);
          cc.alignment = { vertical: 'middle', horizontal: idx === 0 ? 'left' : 'center', indent: idx === 0 ? 1 : 0 };
        });
        tr.height = 24;
        rr++;

        tools.forEach((t, tIdx) => {
          const p = num(t.power_kW ?? t.heat, 0), q = num(t.qty, 1), d = num(t.diversity, 1);
          const row = ws.getRow(rr);
          row.height = 21;
          row.values = [
            t.name,
            p + ' kW × ' + q + ' (同時 ' + d + ')',
            num(t.toAir, 1).toFixed(2) + ' / ' + num(t.toPCW, 0).toFixed(2) + ' / ' + num(t.toExh, 0).toFixed(2),
            t.exhType || 'GEX',
            (p * d * num(t.toAir, 1) * q).toFixed(1) + ' kW · ' + (p * d * num(t.toPCW, 0) * q).toFixed(1) + ' kW · ' + Math.round(num(t.exhaust_CMH ?? t.exhaust, 0) * q * d).toLocaleString() + ' CMH'
          ];
          row.eachCell((cc, j) => {
            cc.font = xFont({ size: 9, bold: j === 5, color: { argb: j <= 4 ? EX.blueDark : EX.ink } });
            cc.alignment = { vertical: 'middle', horizontal: j === 1 ? 'left' : (j === 5 ? 'right' : 'center'), indent: j === 1 ? 1 : 0 };
            if (tIdx % 2) cc.fill = xFill(EX.zebra);
            cc.border = { bottom: { style: 'hair', color: { argb: EX.lineSoft } } };
          });
          rr++;
        });
      }
    });

    /* ===== DOWNLOAD ===== */
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'Cleanroom_CalcBook_' + (meta.docNo || 'CR') + '_Rev' + (meta.rev || 'A') + '_' + today + '.xlsx';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    showToast('Excel 計算書已匯出（' + wb.worksheets.length + ' 個工作表）');
  };
})();
