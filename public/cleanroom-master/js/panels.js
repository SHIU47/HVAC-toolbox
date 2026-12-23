/* Cleanroom Master Pro — Summary, basis, checks, psychro tabs and calc-trace drawer */

function renderISOCheck() {
  const container = $('isoCheckList');
  if (!container) return;

  container.innerHTML = project.rooms.map(r => {
    const c = calcRoom(r);
    const isoG = CRITERIA.isoGuideline[r.isoGrade];
    const isUdf = r.flowRegime === 'UDF';
    const v = num(r.ffu?.v ?? r.ffuV, 0.40);

    let statusText = '符合指引';
    let statusClass = 'badge-pass';

    if (isUdf) {
      if (v < CRITERIA.udfV[0]) {
        statusText = '低於指引 (面風速不足)';
        statusClass = 'badge-warn';
      } else if (v > CRITERIA.udfV[1]) {
        statusText = '高於指引 (能耗偏高提示)';
        statusClass = 'badge-info';
      }
    } else if (isoG) {
      if (c.ach < isoG.achMin) {
        statusText = '低於指引';
        statusClass = 'badge-warn';
      } else if (c.ach > isoG.achMax) {
        statusText = '高於指引 (能耗偏高提示)';
        statusClass = 'badge-info';
      }
    }

    return `
      <div class="sc border-l-4 ${statusClass === 'badge-pass' ? 'border-emerald-500' : 'border-amber-500'} p-3 bg-white">
        <div class="flex justify-between items-center mb-1.5">
          <h4 class="font-semibold text-xs text-slate-800">${esc(r.name)} <span class="text-slate-400 font-normal">(${r.isoGrade ? 'ISO ' + r.isoGrade : 'Custom'})</span></h4>
          <span class="${statusClass} text-[10px]">${statusText}</span>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs mono text-slate-600 bg-slate-50 p-2 rounded-lg">
          <div><span class="text-[9px] text-slate-400 block">流型 (Regime)</span>${isUdf ? 'UDF 單向流' : 'NUDF 非單向流'}</div>
          <div><span class="text-[9px] text-slate-400 block">${isUdf ? '主要判據 (面風速)' : '循環換氣 ACH'}</span>${isUdf ? v.toFixed(2) + ' m/s' : c.ach.toFixed(1) + ' 1/h'}</div>
          <div><span class="text-[9px] text-slate-400 block">天花板覆蓋率</span>${c.coverage.toFixed(1)}%</div>
          <div><span class="text-[9px] text-slate-400 block">指引來源依據</span>${isoG?.source || 'IEST-RP-CC012'}</div>
        </div>
      </div>
    `;
  }).join('');
}

function renderPsychroTab() {
  const r = getRoom();
  if (!r) return;
  const c = calcRoom(r);
  const p = c.psy;

  if ($('psy_t')) $('psy_t').innerText = p.T.toFixed(1) + ' °C';
  if ($('psy_rh')) $('psy_rh').innerText = p.rh.toFixed(0) + ' %';
  if ($('psy_w')) $('psy_w').innerText = p.W_g.toFixed(2) + ' g/kg';
  if ($('psy_h')) $('psy_h').innerText = p.h.toFixed(1) + ' kJ/kg';
  if ($('psy_dp')) $('psy_dp').innerText = p.dp.toFixed(1) + ' °C';
  if ($('psy_dp_max')) $('psy_dp_max').innerText = c.dpMax.toFixed(1) + ' °C';
  if ($('psy_chws')) $('psy_chws').innerText = c.chws.toFixed(1) + ' °C';
  if ($('psy_margin')) { $('psy_margin').innerText = c.dpMargin.toFixed(1) + ' °C'; $('psy_margin').style.color = c.chwsCondense ? 'var(--fail)' : (c.chwsTight ? 'var(--warn)' : 'var(--ok)'); }
  if (typeof renderPsychroChart === 'function' && !$('panel_psychro')?.classList.contains('hidden')) renderPsychroChart();
}

/* ==========================================================================
   PHASE 5 UI LOGIC: TRACE DRAWER, DESIGN BASIS, CHECKS TABLE
   ========================================================================== */

let currentTraceKey = 'dtCoil';

let currentTraceRoomId = null;

function openTrace(traceKey, roomId) {
  currentTraceKey = traceKey;
  currentTraceRoomId = roomId || project.activeId;
  const r = project.rooms.find(x => x.id === currentTraceRoomId) || getRoom();
  if (!r) return;
  const c = calcRoom(r);
  const traces = buildRoomTraces(r, project.basis, c);
  const trace = traces[traceKey];
  if (!trace) return;

  if ($('traceParamSymbol')) $('traceParamSymbol').innerText = trace.symbol;
  if ($('traceParamName')) $('traceParamName').innerText = trace.name;
  if ($('traceRoomName')) $('traceRoomName').innerText = r.name;
  if ($('traceFormulaBox')) $('traceFormulaBox').innerText = trace.formula;
  if ($('traceSubstitutedBox')) $('traceSubstitutedBox').innerText = trace.substituted + '\n= ' + trace.value;
  if ($('traceCritText')) $('traceCritText').innerText = trace.criterion;
  
  if ($('traceStatusBadge')) {
    $('traceStatusBadge').className = 'badge badge-' + trace.status.toLowerCase();
    $('traceStatusBadge').innerText = trace.status;
  }
  if ($('traceNoteText')) $('traceNoteText').innerText = trace.note || '';
  if ($('traceBasisText')) $('traceBasisText').innerText = trace.basis || '';

  // Related metrics shortcuts
  const scContainer = $('traceShortcuts');
  if (scContainer) {
    scContainer.innerHTML = Object.keys(traces).map(k => {
      const t = traces[k];
      const isActive = k === traceKey;
      return '<button class="filter-btn ' + (isActive ? 'active' : '') + '" onclick="openTrace(\'' + k + '\', \'' + r.id + '\')" title="' + esc(t.name) + '">' + esc(t.symbol) + '</button>';
    }).join('');
  }

  $('calcTraceDrawer')?.classList.add('open');
  $('traceBackdrop')?.classList.add('open');
}

function closeTrace() {
  $('calcTraceDrawer')?.classList.remove('open');
  $('traceBackdrop')?.classList.remove('open');
}

function renderBasisTab() {
  const b = project.basis;
  if (!b) return;

  if ($('basis_altitude')) $('basis_altitude').value = b.altitude_m || 0;
  if ($('basis_pressure_auto')) $('basis_pressure_auto').checked = b.pressure_auto ?? true;
  
  // Pressure calculation
  let P = b.pressure_kPa;
  if (b.pressure_auto ?? true) {
    P = calcAtmosphericPressure(b.altitude_m || 0);
    b.pressure_kPa = P;
  }
  if ($('basis_pressure')) $('basis_pressure').value = (P || 101.325).toFixed(2);

  // OA DB & WB
  if ($('basis_oa_db')) $('basis_oa_db').value = b.oa?.db ?? '';
  if ($('basis_oa_wb')) $('basis_oa_wb').value = b.oa?.wb ?? '';

  if (b.oa?.db != null && b.oa?.wb != null && !isNaN(b.oa.db) && !isNaN(b.oa.wb) && b.oa.db !== '') {
    const oaPsy = calcPsychroFromDBWB(b.oa.db, b.oa.wb, P);
    if (oaPsy) {
      if ($('basis_oa_rh')) $('basis_oa_rh').innerText = oaPsy.rh.toFixed(1) + ' %';
      if ($('basis_oa_dp')) $('basis_oa_dp').innerText = oaPsy.dp.toFixed(1) + ' °C';
      if ($('basis_oa_w')) $('basis_oa_w').innerText = oaPsy.W_g.toFixed(2) + ' g/kg';
      if ($('basis_oa_h')) $('basis_oa_h').innerText = oaPsy.h.toFixed(1) + ' kJ/kg';
    }
  } else {
    if ($('basis_oa_rh')) $('basis_oa_rh').innerText = '— (未設定)';
    if ($('basis_oa_dp')) $('basis_oa_dp').innerText = '— (未設定)';
    if ($('basis_oa_w')) $('basis_oa_w').innerText = '— (未設定)';
    if ($('basis_oa_h')) $('basis_oa_h').innerText = '— (未設定)';
  }

  // Room baseline
  if ($('basis_room_t')) $('basis_room_t').value = b.room?.t ?? 23.0;
  if ($('basis_room_rh')) $('basis_room_rh').value = b.room?.rh ?? 45;
  if ($('basis_over_pct')) $('basis_over_pct').value = b.criteria?.overPct ?? CRITERIA.overPct;
  if ($('basis_room_ttol')) $('basis_room_ttol').value = b.room?.tTol ?? 1.0;
  if ($('basis_room_rhtol')) $('basis_room_rhtol').value = b.room?.rhTol ?? 5;

  const rPsy = calcPsychro(b.room?.t ?? 23.0, b.room?.rh ?? 45, P);
  if ($('basis_calc_room_dp')) $('basis_calc_room_dp').innerText = rPsy.dp.toFixed(1);
  if ($('basis_calc_room_w')) $('basis_calc_room_w').innerText = rPsy.W_g.toFixed(2);
  if ($('basis_calc_room_h')) $('basis_calc_room_h').innerText = rPsy.h.toFixed(1);

  // Hydronics
  if ($('basis_chw_mt_s')) $('basis_chw_mt_s').value = b.chw?.mt?.s ?? 13.0;
  if ($('basis_chw_mt_r')) $('basis_chw_mt_r').value = b.chw?.mt?.r ?? 18.0;
  if ($('basis_chw_lt_s')) $('basis_chw_lt_s').value = b.chw?.lt?.s ?? 6.0;
  if ($('basis_chw_lt_r')) $('basis_chw_lt_r').value = b.chw?.lt?.r ?? 12.0;
  if ($('basis_pcw_s')) $('basis_pcw_s').value = b.pcw?.s ?? 18.0;
  if ($('basis_pcw_r')) $('basis_pcw_r').value = b.pcw?.r ?? 23.0;

  // Air & Safety
  if ($('basis_air_rho')) $('basis_air_rho').value = b.air?.rho ?? 1.200;
  if ($('basis_air_cp')) $('basis_air_cp').value = b.air?.cp ?? 1.005;
  if ($('basis_mau_safety')) $('basis_mau_safety').value = b.mauSafety ?? 1.20;
  if ($('basis_crit_dt_coil')) $('basis_crit_dt_coil').value = b.criteria?.dtCoilMax ?? 4.0;
  if ($('basis_crit_approach')) $('basis_crit_approach').value = b.criteria?.approachMin ?? 3.0;
  if ($('basis_crit_dp_margin')) $('basis_crit_dp_margin').value = b.criteria?.dpMargin ?? 1.5;

  renderIsoGuidelinesTable();
}

function renderIsoGuidelinesTable() {
  const tbody = $('basis_iso_guidelines_body');
  if (!tbody) return;
  const guide = project.basis.isoGuideline || CRITERIA.isoGuideline;
  tbody.innerHTML = Object.keys(guide).sort().map(grade => {
    const info = guide[grade];
    return '<tr>' +
      '<td style="font-weight:600; text-align:left;">ISO ' + grade + '</td>' +
      '<td style="text-align:center;">' + (info.regime || (grade === '5' ? 'UDF' : 'NUDF')) + '</td>' +
      '<td><input type="number" class="ei-num" value="' + info.achMin + '" style="width:70px;" onchange="updIsoGuide(\'' + grade + '\', \'achMin\', this.value)"></td>' +
      '<td><input type="number" class="ei-num" value="' + info.achMax + '" style="width:70px;" onchange="updIsoGuide(\'' + grade + '\', \'achMax\', this.value)"></td>' +
      '<td><input type="number" class="ei-num" value="' + (info.covMin || 0) + '" style="width:70px;" onchange="updIsoGuide(\'' + grade + '\', \'covMin\', this.value)"></td>' +
      '<td><input type="text" class="ei-num" value="' + (grade === '5' ? '0.36 ~ 0.54' : '—') + '" style="width:90px;" readonly></td>' +
      '<td style="text-align:left;"><input type="text" class="ei-text" value="' + esc(info.source || '') + '" style="width:100%; text-align:left;" onchange="updIsoGuide(\'' + grade + '\', \'source\', this.value)"></td>' +
    '</tr>';
  }).join('');
}

function updBasis(path, value) {
  pushHistory();
  const parts = path.split('.');
  let obj = project.basis;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!obj[parts[i]]) obj[parts[i]] = {};
    obj = obj[parts[i]];
  }
  const lastKey = parts[parts.length - 1];
  if (typeof value === 'boolean') {
    obj[lastKey] = value;
  } else {
    obj[lastKey] = value === '' ? null : (isNaN(value) ? value : Number(value));
  }

  if (path === 'altitude_m' && project.basis.pressure_auto) {
    project.basis.pressure_kPa = calcAtmosphericPressure(project.basis.altitude_m);
  }
  calcAll();
}

function updIsoGuide(grade, field, value) {
  pushHistory();
  if (!project.basis.isoGuideline) project.basis.isoGuideline = JSON.parse(JSON.stringify(CRITERIA.isoGuideline));
  if (!project.basis.isoGuideline[grade]) project.basis.isoGuideline[grade] = {};
  project.basis.isoGuideline[grade][field] = isNaN(value) ? value : Number(value);
  calcAll();
}

function resetIsoGuidelines() {
  pushHistory();
  project.basis.isoGuideline = JSON.parse(JSON.stringify(CRITERIA.isoGuideline));
  calcAll();
  renderBasisTab();
}

function resetBasisDefaults() {
  pushHistory();
  project.basis = JSON.parse(JSON.stringify(DESIGN_DEFAULTS));
  project.basis.criteria = JSON.parse(JSON.stringify(CRITERIA));
  project.basis.isoGuideline = JSON.parse(JSON.stringify(CRITERIA.isoGuideline));
  calcAll();
  renderBasisTab();
}

let checksFilterMode = 'all';

function setCheckFilter(mode) {
  checksFilterMode = mode;
  $('btn_check_filter_all')?.classList.toggle('active', mode === 'all');
  $('btn_check_filter_warn')?.classList.toggle('active', mode === 'warn');
  renderChecksTab();
}

function renderChecksTab() {
  const tbody = $('checks_table_body');
  const statsBar = $('checks_stats_bar');
  const roomSelect = $('checks_room_select');
  if (!tbody) return;

  if (roomSelect) {
    const curVal = roomSelect.value;
    roomSelect.innerHTML = '<option value="all">所有房間 (全部)</option>' + project.rooms.map(r => {
      return '<option value="' + r.id + '" ' + (curVal === r.id ? 'selected' : '') + '>' + esc(r.name) + '</option>';
    }).join('');
  }

  const selectedRoom = roomSelect?.value || 'all';

  let totalChecks = 0, okCount = 0, warnCount = 0, failCount = 0, infoCount = 0;
  const allRows = [];

  project.rooms.forEach(r => {
    const c = calcRoom(r);
    const rChecks = evaluateRoomChecks(r, project.basis, c);
    rChecks.forEach(chk => {
      totalChecks++;
      if (chk.status === 'OK') okCount++;
      else if (chk.status === 'WARN') warnCount++;
      else if (chk.status === 'FAIL') failCount++;
      else if (chk.status === 'INFO') infoCount++;

      if (checksFilterMode === 'warn' && chk.status !== 'WARN' && chk.status !== 'FAIL') return;
      if (selectedRoom !== 'all' && r.id !== selectedRoom) return;

      allRows.push({
        roomId: r.id,
        roomName: r.name,
        ...chk
      });
    });
  });

  if (statsBar) {
    statsBar.innerHTML = 
      '<span style="font-size:var(--fs-xs); color:var(--text-2); margin-right:4px;">總計: ' + totalChecks + ' 項</span>' +
      '<span class="badge badge-ok">OK: ' + okCount + '</span> ' +
      '<span class="badge badge-warn">WARN: ' + warnCount + '</span> ' +
      '<span class="badge badge-fail">FAIL: ' + failCount + '</span> ' +
      '<span class="badge badge-info">INFO: ' + infoCount + '</span>';
  }

  if (allRows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:24px; color:var(--text-3);">' +
      (checksFilterMode === 'warn' ? '目前無任何警告 (WARN) 或失敗 (FAIL) 檢核項目，系統運作正常。' : '查無符合條件的檢核項目') +
      '</td></tr>';
    return;
  }

  tbody.innerHTML = allRows.map(row => {
    return '<tr onclick="openTrace(\'' + row.traceKey + '\', \'' + row.roomId + '\')" style="cursor:pointer;" title="點擊檢視 ' + esc(row.item) + ' 詳細計算推導過程">' +
      '<td style="font-weight:500; text-align:left;">' + esc(row.roomName) + '</td>' +
      '<td style="text-align:left;">' + esc(row.item) + '</td>' +
      '<td style="font-family:var(--font-num); text-align:right;">' + esc(row.valStr) + '</td>' +
      '<td style="text-align:left; color:var(--text-2); font-size:12px;">' + esc(row.critStr) + '</td>' +
      '<td style="text-align:center;"><span class="badge badge-' + row.status.toLowerCase() + '">' + row.status + '</span></td>' +
      '<td style="text-align:left; color:var(--text-2); font-size:12px;">' + esc(row.basisStr) + '</td>' +
      '<td style="text-align:center;">' +
        '<button class="btn-trace" onclick="event.stopPropagation(); openTrace(\'' + row.traceKey + '\', \'' + row.roomId + '\')" title="開啟計算追溯">ƒ</button>' +
      '</td>' +
    '</tr>';
  }).join('');
}

// Override renderSummary with grouping and MAU coil loads
function renderSummary() {
  const tbody = $('summaryBody');
  const tfoot = $('summaryFoot');
  if (!tbody) return;

  const factor = Number(project.basis?.mauSafety || 1.20);
  if ($('disp_mau_factor')) $('disp_mau_factor').innerText = factor.toFixed(2);

  const groups = {};
  project.rooms.forEach(r => {
    const grp = r.group || '一般生產區 (General)';
    if (!groups[grp]) groups[grp] = [];
    groups[grp].push(r);
  });

  let grandArea = 0, grandTotalFlow = 0, grandFFU = 0, grandHeat = 0, grandDCC = 0, grandPCW = 0, grandExh = 0, grandLeak = 0, grandPeople = 0, grandMauNet = 0, grandMauDes = 0, grandMauCoil = 0;

  let html = '';

  Object.keys(groups).forEach(grpName => {
    const rooms = groups[grpName];
    let grpArea = 0, grpTotalFlow = 0, grpFFU = 0, grpHeat = 0, grpDCC = 0, grpPCW = 0, grpExh = 0, grpLeak = 0, grpPeople = 0, grpMauNet = 0, grpMauDes = 0, grpMauCoil = 0;

    rooms.forEach(r => {
      const c = calcRoom(r);
      const mauCoil = calcMAUCoilLoad(c.mau, project.basis, r);

      const area = num(r.area, 0);
      const ffuQty = num(r.ffu?.qty ?? r.ffuQty, 0);
      const dccLoad = c.dccTotal;
      const pcwLoad = c.toolHeatPCW || 0;
      const exh = c.toolExhaust;
      const leak = c.baseExhaust;
      const people = c.peopleOA || 0;
      const mauNet = c.mau;
      const mauDes = mauNet * factor;
      const coilKW = mauCoil.hasOA ? mauCoil.q_mau_coil_kw : 0;

      grpArea += area;
      grpTotalFlow += c.totalFlow;
      grpFFU += ffuQty;
      grpHeat += c.totalHeat;
      grpDCC += dccLoad;
      grpPCW += pcwLoad;
      grpExh += exh;
      grpLeak += leak;
      grpPeople += people;
      grpMauNet += mauNet;
      grpMauDes += mauDes;
      grpMauCoil += coilKW;

      const isAllOk = c.dtCoilOk && c.approachOk && !c.chwsCondense && c.retOk;
      const statusBadge = isAllOk ? '<span class="badge badge-ok">OK</span>' : (c.chwsCondense ? '<span class="badge badge-fail">FAIL</span>' : '<span class="badge badge-warn">WARN</span>');

      html += '<tr onclick="selectRoom(\'' + r.id + '\'); switchTab(\'room\');" style="cursor:pointer;" title="點擊切換至此房間詳細計算">' +
        '<td style="font-weight:500; text-align:left;">' + esc(r.name) + '</td>' +
        '<td style="text-align:center;">' + (r.isoGrade ? 'ISO ' + r.isoGrade : 'Custom') + '</td>' +
        '<td class="mono">' + area.toFixed(1) + '</td>' +
        '<td class="mono">' + Math.round(c.totalFlow).toLocaleString() + '</td>' +
        '<td class="mono">' + c.ach.toFixed(1) + '</td>' +
        '<td class="mono">' + ffuQty + '</td>' +
        '<td class="mono">' + dccLoad.toFixed(1) + ' <span style="color:var(--text-3); font-size:11px;">(' + (dccLoad/3.51685).toFixed(1) + ' RT)</span></td>' +
        '<td class="mono">' + Math.round(c.chw_LPM) + '</td>' +
        '<td class="mono">' + pcwLoad.toFixed(1) + '</td>' +
        '<td class="mono">' + Math.round(exh).toLocaleString() + '</td>' +
        '<td class="mono">' + Math.round(leak).toLocaleString() + '</td>' +
        '<td class="mono">' + Math.round(people).toLocaleString() + '</td>' +
        '<td class="mono" style="font-weight:600; color:var(--accent);">' + Math.round(mauDes).toLocaleString() + '</td>' +
        '<td class="mono">' + (mauCoil.hasOA ? coilKW.toFixed(1) : '—') + '</td>' +
        '<td style="text-align:center;">' + statusBadge + '</td>' +
      '</tr>';
    });

    // Subtotal
    html += '<tr class="group-subtotal-row">' +
      '<td style="text-align:left; font-weight:600;">[小計] ' + esc(grpName) + '</td>' +
      '<td style="text-align:center;">' + rooms.length + ' 房</td>' +
      '<td class="mono">' + grpArea.toFixed(1) + '</td>' +
      '<td class="mono">' + Math.round(grpTotalFlow).toLocaleString() + '</td>' +
      '<td class="mono">—</td>' +
      '<td class="mono">' + grpFFU + '</td>' +
      '<td class="mono">' + grpDCC.toFixed(1) + ' <span style="font-size:11px;">(' + (grpDCC/3.51685).toFixed(1) + ' RT)</span></td>' +
      '<td class="mono">—</td>' +
      '<td class="mono">' + grpPCW.toFixed(1) + '</td>' +
      '<td class="mono">' + Math.round(grpExh).toLocaleString() + '</td>' +
      '<td class="mono">' + Math.round(grpLeak).toLocaleString() + '</td>' +
      '<td class="mono">' + Math.round(grpPeople).toLocaleString() + '</td>' +
      '<td class="mono">' + Math.round(grpMauDes).toLocaleString() + '</td>' +
      '<td class="mono">' + (grpMauCoil > 0 ? grpMauCoil.toFixed(1) : '—') + '</td>' +
      '<td style="text-align:center;">—</td>' +
    '</tr>';

    grandArea += grpArea;
    grandTotalFlow += grpTotalFlow;
    grandFFU += grpFFU;
    grandHeat += grpHeat;
    grandDCC += grpDCC;
    grandPCW += grpPCW;
    grandExh += grpExh;
    grandLeak += grpLeak;
    grandPeople += grpPeople;
    grandMauNet += grpMauNet;
    grandMauDes += grpMauDes;
    grandMauCoil += grpMauCoil;
  });

  tbody.innerHTML = html;

  if (tfoot) {
    tfoot.innerHTML = '<tr style="background:var(--panel-2); font-weight:600; border-top:2px solid var(--line);">' +
      '<td style="text-align:left;">全廠總計 (Grand Total)</td>' +
      '<td style="text-align:center;">' + project.rooms.length + ' 間</td>' +
      '<td class="mono">' + grandArea.toFixed(1) + '</td>' +
      '<td class="mono">' + Math.round(grandTotalFlow).toLocaleString() + '</td>' +
      '<td class="mono">—</td>' +
      '<td class="mono">' + grandFFU + '</td>' +
      '<td class="mono">' + grandDCC.toFixed(1) + ' <span style="font-size:11px;">(' + (grandDCC/3.51685).toFixed(1) + ' RT)</span></td>' +
      '<td class="mono">—</td>' +
      '<td class="mono">' + grandPCW.toFixed(1) + '</td>' +
      '<td class="mono">' + Math.round(grandExh).toLocaleString() + '</td>' +
      '<td class="mono">' + Math.round(grandLeak).toLocaleString() + '</td>' +
      '<td class="mono">' + Math.round(grandPeople).toLocaleString() + '</td>' +
      '<td class="mono" style="color:var(--accent);">' + Math.round(grandMauDes).toLocaleString() + '</td>' +
      '<td class="mono">' + (grandMauCoil > 0 ? grandMauCoil.toFixed(1) : '—') + '</td>' +
      '<td style="text-align:center;">—</td>' +
    '</tr>';
  }
}
