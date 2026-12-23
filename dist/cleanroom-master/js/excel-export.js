/* Cleanroom Master Pro — Formatted Excel calculation book (ExcelJS, lazy-loaded; falls back to plain SheetJS export) */

const EXCELJS_SRC = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
let _excelJsLoading = null;

function loadExcelJS() {
  if (window.ExcelJS) return Promise.resolve();
  if (_excelJsLoading) return _excelJsLoading;
  _excelJsLoading = new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = EXCELJS_SRC;
    s.onload = ok;
    s.onerror = () => { _excelJsLoading = null; fail(new Error('exceljs')); };
    document.head.appendChild(s);
  });
  return _excelJsLoading;
}

/* ---------- Style kit ---------- */
const XS = {
  font: 'Microsoft JhengHei',
  ink: 'FF141A23', inkSoft: 'FF485160', mute: 'FF8A93A3',
  input: 'FF1F4FBF', inputFill: 'FFEEF3FD',
  head: 'FF1E2631', section: 'FFE9EEF6', zebra: 'FFF7F8FA', line: 'FFD9DEE6',
  ok: 'FF1E7A46', okFill: 'FFE7F4EC', warn: 'FF9A5806', warnFill: 'FFFBF1E0', fail: 'FFB42318', failFill: 'FFFBEAE8',
  totalFill: 'FFE3E9F3'
};
const xFill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const xBorder = (argb = XS.line) => ({ top: { style: 'thin', color: { argb } }, bottom: { style: 'thin', color: { argb } }, left: { style: 'thin', color: { argb } }, right: { style: 'thin', color: { argb } } });
const xFont = (o = {}) => Object.assign({ name: XS.font, size: 10, color: { argb: XS.ink } }, o);

function xSheet(wb, name, opts = {}) {
  const ws = wb.addWorksheet(name, {
    properties: { defaultRowHeight: 18 },
    views: [{ state: opts.freeze ? 'frozen' : 'normal', ySplit: opts.freeze || 0, showGridLines: false }],
    pageSetup: { paperSize: 9, orientation: opts.landscape ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.25, footer: 0.25 } },
    headerFooter: { oddFooter: '&8' + (project.meta?.docNo || 'CR-CALC') + '  Rev ' + (project.meta?.rev || 'A') + '&R&8&P / &N' }
  });
  if (opts.tab) ws.properties.tabColor = { argb: opts.tab };
  return ws;
}

function xTitle(ws, title, sub, span) {
  ws.mergeCells(1, 1, 1, span);
  const t = ws.getCell(1, 1);
  t.value = title;
  t.font = xFont({ size: 15, bold: true });
  t.alignment = { vertical: 'middle' };
  ws.getRow(1).height = 28;
  if (sub) {
    ws.mergeCells(2, 1, 2, span);
    const s = ws.getCell(2, 1);
    s.value = sub;
    s.font = xFont({ size: 9, color: { argb: XS.mute } });
  }
  ws.getRow(3).height = 8;
}

function xHeaderRow(ws, rowNo, labels, widths) {
  const row = ws.getRow(rowNo);
  labels.forEach((l, i) => {
    const c = row.getCell(i + 1);
    c.value = l;
    c.font = xFont({ bold: true, color: { argb: 'FFFFFFFF' }, size: 9.5 });
    c.fill = xFill(XS.head);
    c.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'center', wrapText: true };
    c.border = xBorder(XS.head);
  });
  row.height = 30;
  if (widths) widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
}

function xStatusCell(cell, status) {
  const map = { OK: [XS.ok, XS.okFill], WARN: [XS.warn, XS.warnFill], FAIL: [XS.fail, XS.failFill], INFO: ['FF3B587D', 'FFF0F3F7'] };
  const [fg, bg] = map[status] || [XS.inkSoft, 'FFFFFFFF'];
  cell.value = status;
  cell.font = xFont({ bold: true, color: { argb: fg }, size: 9.5 });
  cell.fill = xFill(bg);
  cell.alignment = { horizontal: 'center', vertical: 'middle' };
}

/* ---------- Workbook ---------- */
async function exportExcel() {
  const btn = document.querySelector('[onclick="exportExcel()"]');
  const label = btn?.querySelector('.hdr-label');
  const prev = label?.textContent;
  if (btn) { btn.disabled = true; if (label) label.textContent = '產生中…'; }
  try {
    await loadExcelJS();
    await buildStyledWorkbook();
  } catch (e) {
    console.warn('ExcelJS unavailable, falling back to plain export:', e);
    if (typeof exportExcelBasic === 'function') exportExcelBasic();
  } finally {
    if (btn) { btn.disabled = false; if (label) label.textContent = prev; }
  }
}

async function buildStyledWorkbook() {
  const meta = project.meta || {};
  const basis = project.basis || DESIGN_DEFAULTS;
  const factor = num(basis.mauSafety, 1.20);
  const today = meta.date || new Date().toISOString().slice(0, 10);
  const wb = new ExcelJS.Workbook();
  wb.creator = meta.engineer || 'Cleanroom Master Pro';
  wb.created = new Date();

  const rooms = project.rooms.map((r, i) => ({ r, c: calcRoom(r), idx: i }));
  const roomSheetName = (r, i) => {
    const clean = r.name.replace(/[\\/*?:[\]]/g, '_');
    return (/^\d/.test(clean) ? clean : String(i + 1).padStart(2, '0') + ' ' + clean).slice(0, 31);
  };

  /* ===== 1. Cover ===== */
  {
    const ws = xSheet(wb, '封面 Cover', { tab: 'FF141A23' });
    ws.getColumn(1).width = 4; ws.getColumn(2).width = 26; ws.getColumn(3).width = 52; ws.getColumn(4).width = 4;
    ws.getRow(2).height = 40;
    ws.mergeCells('B2:C2');
    const t = ws.getCell('B2');
    t.value = meta.projectName || '無塵室空調工程計算書';
    t.font = xFont({ size: 18, bold: true });
    t.alignment = { vertical: 'bottom' };
    ws.mergeCells('B3:C3');
    ws.getCell('B3').value = '無塵室熱流與空調負荷計算書 · Cleanroom HVAC Calculation Book';
    ws.getCell('B3').font = xFont({ size: 10.5, color: { argb: XS.inkSoft } });

    const tb = [
      ['專案名稱 Project', meta.projectName], ['專案案號 Project No.', meta.projectNo], ['文件編號 Doc No.', meta.docNo],
      ['版次 Revision', 'Rev ' + (meta.rev || 'A')], ['業主 Client', meta.client], ['計算 Prepared by', meta.engineer],
      ['審核 Checked by', meta.checker], ['日期 Date', today], ['依據 Standards', 'ISO 14644-1/-3/-4 · IEST-RP-CC012 · ASHRAE Fundamentals']
    ];
    tb.forEach(([k, v], i) => {
      const rr = 5 + i;
      ws.getRow(rr).height = 22;
      const a = ws.getCell(rr, 2), b = ws.getCell(rr, 3);
      a.value = k; b.value = v || '—';
      a.font = xFont({ size: 9.5, color: { argb: XS.inkSoft } });
      b.font = xFont({ bold: i < 3, size: 10.5 });
      a.fill = xFill(XS.zebra);
      [a, b].forEach(cc => { cc.border = xBorder(); cc.alignment = { vertical: 'middle', indent: 1 }; });
    });

    let rr = 5 + tb.length + 2;
    ws.getCell(rr, 2).value = '標示說明';
    ws.getCell(rr, 2).font = xFont({ bold: true });
    const legend = [
      ['藍字・淺藍底', '工程師輸入值', { font: xFont({ color: { argb: XS.input }, bold: true }), fill: xFill(XS.inputFill) }],
      ['黑字', '計算結果', { font: xFont({ bold: true }) }],
      ['OK', '符合設計準則', { font: xFont({ bold: true, color: { argb: XS.ok } }), fill: xFill(XS.okFill) }],
      ['WARN', '建議檢討', { font: xFont({ bold: true, color: { argb: XS.warn } }), fill: xFill(XS.warnFill) }],
      ['FAIL', '不符合 · 需修改', { font: xFont({ bold: true, color: { argb: XS.fail } }), fill: xFill(XS.failFill) }]
    ];
    legend.forEach(([k, v, st], i) => {
      const a = ws.getCell(rr + 1 + i, 2), b = ws.getCell(rr + 1 + i, 3);
      a.value = k; b.value = v;
      Object.assign(a, st);
      a.alignment = { horizontal: 'center' };
      a.border = xBorder(); b.border = xBorder();
      b.font = xFont({ color: { argb: XS.inkSoft } });
      b.alignment = { indent: 1 };
    });

    rr += legend.length + 3;
    ws.getCell(rr, 2).value = '工作表目錄';
    ws.getCell(rr, 2).font = xFont({ bold: true });
    const index = [['設計基準 Basis', '全場物性、外氣與室內條件、水系統與檢核準則'], ['全廠匯總 Summary', '依分區小計循環風量、冷量、排氣與新風'],
      ['檢核總表 Checks', '各房間工程檢核結果'], ...rooms.map(({ r }, i) => [roomSheetName(r, i), '房間詳細計算 · ISO ' + r.isoGrade + ' ' + (r.flowRegime || '')])];
    index.forEach(([k, v], i) => {
      const a = ws.getCell(rr + 1 + i, 2), b = ws.getCell(rr + 1 + i, 3);
      a.value = { text: k, hyperlink: "#'" + k + "'!A1" };
      a.font = xFont({ color: { argb: XS.input }, underline: true });
      b.value = v; b.font = xFont({ color: { argb: XS.inkSoft }, size: 9.5 });
    });
    if (meta.notes) {
      const nr = rr + index.length + 3;
      ws.getCell(nr, 2).value = '備註';
      ws.getCell(nr, 2).font = xFont({ bold: true });
      ws.mergeCells(nr + 1, 2, nr + 1, 3);
      ws.getCell(nr + 1, 2).value = meta.notes;
      ws.getCell(nr + 1, 2).alignment = { wrapText: true, vertical: 'top' };
      ws.getRow(nr + 1).height = 48;
    }
  }

  /* ===== 2. Design basis ===== */
  {
    const ws = xSheet(wb, '設計基準 Basis', { tab: 'FF4F5D75' });
    xTitle(ws, '全場設計基準 Design Basis', '個別房間未自訂時繼承此處數值', 4);
    xHeaderRow(ws, 4, ['項目', '數值', '單位', '說明 / 依據'], [34, 14, 11, 46]);
    const v = (x, d) => (x == null || x === '' ? null : Number(x));
    const groups = [
      ['大氣與外氣', [
        ['海拔高度', v(basis.altitude_m), 'm', '廠址地表海拔', true],
        ['大氣壓力', Number(num(basis.pressure_kPa, 101.325).toFixed(2)), 'kPa', 'ASHRAE 標準大氣', false],
        ['外氣設計乾球 OA DB', v(basis.oa?.db), '°C', '夏季空調設計條件', true],
        ['外氣設計濕球 OA WB', v(basis.oa?.wb), '°C', '夏季空調設計條件', true]]],
      ['室內基準', [
        ['室溫', num(basis.room?.t, 23), '°C', '', true], ['相對濕度', num(basis.room?.rh, 45), '%', '', true],
        ['溫度公差', num(basis.room?.tTol, 1), '±°C', 'SEMI S8 / 製程需求', true], ['濕度公差', num(basis.room?.rhTol, 5), '±%', '', true]]],
      ['水系統', [
        ['中溫冰水 MT CHWS / CHWR', (basis.chw?.mt?.s ?? 13) + ' / ' + (basis.chw?.mt?.r ?? 18), '°C', 'DCC 乾盤管', true],
        ['低溫冰水 LT CHWS / CHWR', (basis.chw?.lt?.s ?? 6) + ' / ' + (basis.chw?.lt?.r ?? 12), '°C', 'MAU 除濕盤管', true],
        ['製程冷卻水 PCWS / PCWR', (basis.pcw?.s ?? 18) + ' / ' + (basis.pcw?.r ?? 23), '°C', '機台水冷', true]]],
      ['物性與係數', [
        ['空氣密度 ρ', num(basis.air?.rho, 1.2), 'kg/m³', '', true], ['空氣定壓比熱 cp', num(basis.air?.cp, 1.005), 'kJ/kg·K', '', true],
        ['MAU 安全係數', factor, '×', '設計新風 = 淨新風 × 係數', true],
        ['人員顯熱 / 潛熱', (num(basis.people?.sensiblePerPerson, 0.075) * 1000) + ' / ' + (num(basis.people?.latentPerPerson, 0.055) * 1000), 'W/人', 'ASHRAE Fundamentals Ch.18 站立輕作業', false],
        ['人員新風', num(basis.people?.oaPerPerson, 30), 'CMH/人', '', false]]],
      ['檢核準則', [
        ['盤管溫降 ΔT_coil 上限', num(basis.criteria?.dtCoilMax ?? CRITERIA.dtCoilMax, 4), 'K', '', false],
        ['盤管 Approach 下限', num(basis.criteria?.approachMin ?? CRITERIA.approachMin, 3), 'K', 'T_coil,lv − CHWS', false],
        ['露點裕度下限', num(basis.criteria?.dpMargin ?? CRITERIA.dpMargin, 1.5), 'K', 'CHWS − 公差上限露點', false],
        ['MAU 出風露點控制裕度', CRITERIA.mauDpMargin, 'K', '低於室內露點', false],
        ['DCC 面風速上限', CRITERIA.dccVmax, 'm/s', '', false],
        ['UDF 斷面平均風速', CRITERIA.udfV[0] + ' – ' + CRITERIA.udfV[1], 'm/s', 'ISO 14644-4', false],
        ['回風開口面風速上限（地板 / 側牆 / 天花）', CRITERIA.retVfloor + ' / ' + CRITERIA.retVwall + ' / ' + CRITERIA.retVceil, 'm/s', '', false]]]
    ];
    let rr = 5;
    groups.forEach(([g, items]) => {
      ws.mergeCells(rr, 1, rr, 4);
      const gc = ws.getCell(rr, 1);
      gc.value = g; gc.font = xFont({ bold: true, size: 10 }); gc.fill = xFill(XS.section);
      ws.getRow(rr).height = 20;
      rr++;
      items.forEach(([k, val, unit, note, isInput]) => {
        const row = ws.getRow(rr);
        row.values = [k, val == null ? '—' : val, unit, note];
        row.getCell(1).font = xFont();
        const vc = row.getCell(2);
        vc.alignment = { horizontal: 'right' };
        vc.font = xFont(isInput ? { color: { argb: XS.input }, bold: true } : { bold: true });
        if (isInput) vc.fill = xFill(XS.inputFill);
        row.getCell(3).font = xFont({ color: { argb: XS.mute } });
        row.getCell(4).font = xFont({ color: { argb: XS.inkSoft }, size: 9 });
        for (let i = 1; i <= 4; i++) row.getCell(i).border = { bottom: { style: 'thin', color: { argb: XS.line } } };
        rr++;
      });
      rr++;
    });
  }

  /* ===== 3. Summary (grouped by zone) ===== */
  {
    const ws = xSheet(wb, '全廠匯總 Summary', { tab: 'FF2F5FD0', landscape: true, freeze: 4 });
    xTitle(ws, '全廠系統負載匯總 Plant Summary', 'MAU 安全係數 ' + factor.toFixed(2) + ' · 依分區小計', 17);
    const hdr = ['房間', '等級', '流型', '面積\nm²', '循環風量\nCMH', 'ACH\n1/h', 'FFU\n台', '顯熱\nkW', 'DCC 冷量\nkW', 'DCC\nRT', '冰水\nLPM',
      'PCW\nkW', '排氣\nCMH', '正壓洩漏\nCMH', 'MAU 設計\nCMH', 'MAU 冷量\nkW', '檢核'];
    xHeaderRow(ws, 4, hdr, [26, 8, 7, 9, 12, 8, 7, 9, 10, 8, 9, 9, 10, 10, 11, 10, 8]);
    const fmts = [null, null, null, '#,##0.0', '#,##0', '0.0', '#,##0', '#,##0.0', '#,##0.0', '0.0', '#,##0', '#,##0.0', '#,##0', '#,##0', '#,##0', '#,##0.0', null];
    const sumCols = [4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
    const groups = {};
    rooms.forEach(o => { const g = o.r.group || '未分區'; (groups[g] = groups[g] || []).push(o); });
    let rr = 5;
    const grand = {};
    const writeTotal = (label, totals, fill, bold) => {
      const row = ws.getRow(rr);
      row.getCell(1).value = label;
      sumCols.forEach(ci => { row.getCell(ci).value = totals[ci] || 0; row.getCell(ci).numFmt = fmts[ci - 1]; });
      row.getCell(10).value = (totals[9] || 0) / 3.51685;
      for (let i = 1; i <= hdr.length; i++) {
        const cc = row.getCell(i);
        cc.font = xFont({ bold: true, size: bold ? 10.5 : 10 });
        cc.fill = xFill(fill);
        cc.border = { top: { style: bold ? 'medium' : 'thin', color: { argb: bold ? XS.ink : XS.line } }, bottom: { style: 'thin', color: { argb: XS.line } } };
      }
      row.height = 20;
      rr++;
    };
    Object.keys(groups).forEach(g => {
      ws.mergeCells(rr, 1, rr, hdr.length);
      const gc = ws.getCell(rr, 1);
      gc.value = g; gc.font = xFont({ bold: true, color: { argb: XS.inkSoft } }); gc.fill = xFill(XS.section);
      rr++;
      const sub = {};
      groups[g].forEach(({ r, c }, k) => {
        const mc = calcMAUCoilLoad(c.mau, basis, r);
        const chk = evaluateRoomChecks(r, basis, c);
        const st = chk.some(x => x.status === 'FAIL') ? 'FAIL' : (chk.some(x => x.status === 'WARN') ? 'WARN' : 'OK');
        const vals = [r.name, 'ISO ' + r.isoGrade, r.flowRegime || 'NUDF', num(r.area, 0), c.totalFlow, c.ach, num(r.ffu?.qty ?? r.ffuQty, 0),
          c.totalHeat, c.dccTotal, c.dccTotal / 3.51685, c.chw_LPM, c.toolHeatPCW || 0, c.toolExhaust, c.baseExhaust, c.mau * factor,
          mc.hasOA ? mc.q_mau_coil_kw : null, st];
        const row = ws.getRow(rr);
        vals.forEach((v, i) => {
          const cc = row.getCell(i + 1);
          if (i === 16) { xStatusCell(cc, v); return; }
          cc.value = v == null ? '—' : v;
          if (fmts[i] && typeof v === 'number') cc.numFmt = fmts[i];
          cc.font = xFont();
          cc.alignment = { horizontal: i === 0 ? 'left' : (i < 3 ? 'center' : 'right'), vertical: 'middle' };
          if (k % 2) cc.fill = xFill(XS.zebra);
          cc.border = { bottom: { style: 'hair', color: { argb: XS.line } } };
        });
        sumCols.forEach(ci => { const v = vals[ci - 1]; if (typeof v === 'number') { sub[ci] = (sub[ci] || 0) + v; grand[ci] = (grand[ci] || 0) + v; } });
        rr++;
      });
      writeTotal('小計 · ' + g, sub, 'FFF1F4F9', false);
    });
    rr++;
    writeTotal('全廠總計 Grand Total', grand, XS.totalFill, true);
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: hdr.length } };
  }

  /* ===== 4. Checks ===== */
  {
    const ws = xSheet(wb, '檢核總表 Checks', { tab: 'FF1E7A46', landscape: true, freeze: 4 });
    xTitle(ws, '工程檢核總表 Engineering Checks', null, 6);
    xHeaderRow(ws, 4, ['房間', '檢核項目', '計算值', '設計準則', '判定', '依據'], [24, 26, 18, 22, 9, 46]);
    let rr = 5, n = 0;
    rooms.forEach(({ r, c }) => {
      evaluateRoomChecks(r, basis, c).forEach(chk => {
        const row = ws.getRow(rr);
        row.values = [r.name, chk.item, chk.valStr, chk.critStr, '', chk.basisStr];
        xStatusCell(row.getCell(5), chk.status);
        [1, 2, 3, 4, 6].forEach(i => {
          const cc = row.getCell(i);
          cc.font = xFont({ size: 9.5, color: { argb: i === 6 ? XS.inkSoft : XS.ink } });
          cc.alignment = { vertical: 'middle', horizontal: i === 3 ? 'right' : 'left', wrapText: i === 6 };
          if (n % 2) cc.fill = xFill(XS.zebra);
          cc.border = { bottom: { style: 'hair', color: { argb: XS.line } } };
        });
        rr++; n++;
      });
    });
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: 6 } };
  }

  /* ===== 5. Room sheets ===== */
  rooms.forEach(({ r, c }, i) => {
    const ws = xSheet(wb, roomSheetName(r, i), { tab: 'FF0E8A7E', freeze: 5 });
    const lay = typeof roomLayout === 'function' ? roomLayout(r) : { ret: 'floor', sides: 'one', dcc: 'chase' };
    xTitle(ws, r.name, (r.group ? r.group + ' · ' : '') + 'ISO ' + r.isoGrade + ' · ' + (r.flowRegime || 'NUDF') +
      ' · ' + (RET_TYPES?.[lay.ret]?.label || '') + (lay.ret !== 'ceiling' ? (lay.sides === 'both' ? '（雙側）' : '（單側）') : '') +
      ' · DCC 於' + (DCC_LOCS?.[lay.dcc] || ''), 5);
    xHeaderRow(ws, 5, ['參數', '數值', '單位', '性質', '公式 / 依據'], [32, 14, 9, 7, 52]);
    const quick = (r.heat?.mode || r.heatMode) === 'quick';
    const lv = calcMAULeaving(r, basis, c.mau, basis.pressure_kPa);
    const mc = calcMAUCoilLoad(c.mau, basis, r);
    const I = (k, v, u, f) => [k, v, u, '輸入', f];
    const C = (k, v, u, f) => [k, v, u, '計算', f];
    const sections = [
      ['01 空間', [
        I('房間面積', num(r.area, 0), 'm²', ''), I('天花淨高', num(r.height, 0), 'm', ''),
        C('淨體積', c.vol, 'm³', 'V = A × H')]],
      ['02 室內條件', [
        I('回風溫度', c.tReturn, '°C', ''), I('相對濕度', num(r.env?.rh ?? r.rh, 45), '%', ''),
        I('送風設定溫度', num(r.env?.tSupplySet ?? r.tempOut, 21.5), '°C', ''),
        C('室內露點', c.dp, '°C', 'Magnus'), C('含濕量', c.psy.W_g, 'g/kg', 'W = 0.622·Pw/(P−Pw)'),
        C('實際送風溫度', c.t_supply_calc, '°C', 'T_sa = T_ra − Q_s / (ρ·cp·V_ffu)')]],
      ['03 熱負荷', quick ? [
        I('單位面積顯熱（初估）', num(r.heat?.quickDensity, 0.3), 'kW/m²', '含機台・FFU・人員・照明'),
        C('總顯熱', c.totalHeat, 'kW', 'Q = A × q'), I('常駐人員', num(r.people?.count, 0), '人', ''),
        C('總潛熱', c.latentTotal || 0, 'kW', '人員 + 製程 → 由 MAU 承擔')] : [
        I('背景熱密度', num(r.heat?.bgDensity ?? r.unitHeat, 0.15), 'kW/m²', '照明・結構'),
        I('常駐人員', num(r.people?.count, 0), '人', ''), I('製程潛熱', num(r.heat?.latentExtra, 0), 'kW', ''),
        C('FFU 散熱', c.ffuHeat, 'kW', 'Σ FFU 功耗'), C('機台入室顯熱', c.toolHeatAir, 'kW', 'Σ P × 同時係數 × 空氣比例'),
        C('人員顯熱', c.peopleHeat || 0, 'kW', '人數 × 顯熱/人'),
        C('總顯熱', c.totalHeat, 'kW', 'Q_s = Q_bg + Q_tool + Q_ffu + Q_people'),
        C('總潛熱', c.latentTotal || 0, 'kW', '人員 + 製程 → 由 MAU 承擔')]],
      ['04 FFU', [
        I('濾網面積', num(r.ffu?.size ?? r.ffuSize, 1.44), 'm²/台', ''), I('台數', num(r.ffu?.qty ?? r.ffuQty, 0), '台', ''),
        I('出風面風速', num(r.ffu?.v ?? r.ffuV, 0.4), 'm/s', ''), C('循環風量', c.totalFlow, 'CMH', 'V = n × v × A × 3600'),
        C('換氣次數', c.ach, '1/h', 'ACH = V / Vol'), C('天花覆蓋率', c.coverage, '%', 'n × A / A_room')]],
      ['05 回風', [
        I('回風開口淨面積', c.retArea, 'm²', ''), C('開口面風速', c.retFaceV, 'm/s', 'v = V / (3600 × A_ret)'),
        C('面風速上限', c.retVlim, 'm/s', ''), C('最小開口面積', c.recReturnArea, 'm²', 'A = V / (3600 × v_max)')]],
      ['06 乾盤管 DCC', [
        I('冰水進水 CHWS', c.chws, '°C', ''), C('盤管負荷', c.dccTotal, 'kW', 'Q_coil = Q_s − Q_MAU 抵減'),
        C('盤管冷凍噸', c.dccTotal / 3.51685, 'RT', '1 RT = 3.51685 kW'), C('盤管溫降 ΔT_coil', c.dtCoil, 'K', 'ΔT = Q / (ρ·cp·V_dcc)'),
        C('Approach', c.approach, 'K', 'T_coil,lv − CHWS'), C('上限露點', c.dpMax, '°C', 'T_dp @ (T+' + c.tTol + ' °C, RH+' + c.rhTol + ' %)'), C('露點裕度', c.dpMargin, 'K', 'CHWS − 上限露點'),
        C('冰水流量', c.chw_LPM, 'LPM', 'm = Q / (4.186 × ΔT_w)')]],
      ['07 新風與正壓', [
        r.leak?.method === 'crack'
          ? I('縫隙法 ΔP / 面積', num(r.leak?.dp_Pa, 15) + ' Pa / ' + num(r.leak?.area_m2, 0.05) + ' m²', '', 'Q = 0.65·A·√(2ΔP/ρ)')
          : I('正壓洩漏換氣', num(r.leak?.ach ?? r.mauTarget, 1.2), '1/h', ''),
        C('正壓洩漏量', c.baseExhaust, 'CMH', ''), C('機台排氣', c.toolExhaust, 'CMH', 'Σ 排氣 × 數量 × 同時係數'),
        C('人員新風', c.peopleOA || 0, 'CMH', '人數 × 新風/人'), C('MAU 淨新風', c.mau, 'CMH', 'max(排氣 + 洩漏, 人員新風)'),
        C('MAU 設計新風', c.mau * factor, 'CMH', '× 安全係數 ' + factor.toFixed(2)),
        C('MAU 出風露點需求', lv.lvDp, '°C', lv.governs === 'latent' ? '由室內潛熱決定' : '室內露點 − 控制裕度'),
        C('MAU 盤管冷量', mc.hasOA ? mc.q_mau_coil_kw : null, 'kW', mc.hasOA ? 'ṁ × (h_OA − h_lv)' : '外氣條件未設定')]]
    ];
    let rr = 6;
    sections.forEach(([title, items]) => {
      ws.mergeCells(rr, 1, rr, 5);
      const gc = ws.getCell(rr, 1);
      gc.value = title; gc.font = xFont({ bold: true }); gc.fill = xFill(XS.section);
      ws.getRow(rr).height = 20;
      rr++;
      items.forEach(([k, v, u, kind, f]) => {
        const row = ws.getRow(rr);
        const isIn = kind === '輸入';
        row.getCell(1).value = k;
        const vc = row.getCell(2);
        vc.value = v == null ? '—' : (typeof v === 'number' ? Number(v.toFixed(3)) : v);
        if (typeof v === 'number') vc.numFmt = Number.isInteger(v) || Math.abs(v) >= 1000 ? '#,##0' : (Math.abs(v) >= 100 ? '#,##0.0' : '0.00');
        vc.alignment = { horizontal: 'right' };
        vc.font = xFont(isIn ? { bold: true, color: { argb: XS.input } } : { bold: true });
        if (isIn) vc.fill = xFill(XS.inputFill);
        row.getCell(3).value = u;
        row.getCell(3).font = xFont({ color: { argb: XS.mute }, size: 9 });
        row.getCell(4).value = kind;
        row.getCell(4).font = xFont({ size: 8.5, color: { argb: isIn ? XS.input : XS.mute } });
        row.getCell(4).alignment = { horizontal: 'center' };
        row.getCell(5).value = f;
        row.getCell(5).font = xFont({ size: 9, color: { argb: XS.inkSoft } });
        for (let j = 1; j <= 5; j++) row.getCell(j).border = { bottom: { style: 'hair', color: { argb: XS.line } } };
        rr++;
      });
    });

    // Process tools
    const tools = r.tools || [];
    if (tools.length) {
      rr++;
      ws.mergeCells(rr, 1, rr, 5);
      ws.getCell(rr, 1).value = '08 製程機台';
      ws.getCell(rr, 1).font = xFont({ bold: true }); ws.getCell(rr, 1).fill = xFill(XS.section);
      rr++;
      const tr = ws.getRow(rr);
      tr.values = ['機台', '發熱 kW × 數量', '空氣/PCW/排氣', '排氣類別', '空氣側 kW · PCW kW · 排氣 CMH'];
      tr.eachCell(cc => { cc.font = xFont({ bold: true, size: 9, color: { argb: XS.inkSoft } }); cc.border = { bottom: { style: 'thin', color: { argb: XS.line } } }; });
      rr++;
      tools.forEach(t => {
        const p = num(t.power_kW ?? t.heat, 0), q = num(t.qty, 1), d = num(t.diversity, 1);
        const row = ws.getRow(rr);
        row.values = [t.name, p + ' × ' + q, num(t.toAir, 1) + ' / ' + num(t.toPCW, 0) + ' / ' + num(t.toExh, 0), t.exhType || 'GEX',
          (p * d * num(t.toAir, 1) * q).toFixed(1) + ' · ' + (p * d * num(t.toPCW, 0) * q).toFixed(1) + ' · ' + Math.round(num(t.exhaust_CMH ?? t.exhaust, 0) * q * d).toLocaleString()];
        row.eachCell((cc, j) => { cc.font = xFont({ size: 9.5, color: { argb: j <= 4 ? XS.input : XS.ink } }); cc.border = { bottom: { style: 'hair', color: { argb: XS.line } } }; });
        rr++;
      });
    }
  });

  /* ===== Download ===== */
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'Cleanroom_CalcBook_' + (meta.docNo || 'CR') + '_Rev' + (meta.rev || 'A') + '_' + today + '.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  showToast('Excel 計算書已匯出（' + wb.worksheets.length + ' 個工作表）');
}
