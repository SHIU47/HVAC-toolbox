/* Cleanroom Master Pro — App controller: calcAll, room UI binding, room/tool/DCC CRUD, tabs, meta, shortcuts */

function refreshRoomUI() {
  const r = getRoom();
  if (!r) return;
  const c = calcRoom(r);

  // Form fields — shown in display units; the field being edited is never overwritten
  const setIn = (id, v, dim) => {
    const el = $(id);
    if (!el || el === document.activeElement) return;
    if (v == null || v === '' || (typeof v === 'number' && isNaN(v))) { el.value = ''; return; }
    el.value = dim ? Number(toDisp(Number(v), dim, 3)) : v;
  };
  setIn('aRoomName', r.name);
  setIn('aIsoGrade', r.isoGrade || '');
  setIn('aFlowRegime', r.flowRegime || 'NUDF');
  setIn('aArea', r.area, 'area');
  setIn('aHeight', r.height, 'len');
  setIn('aTempIn', r.env?.tReturn ?? r.tempIn, 'temp');
  setIn('aTempOut', r.env?.tSupplySet ?? r.tempOut, 'temp');
  setIn('aRh', r.env?.rh ?? r.rh);
  setIn('aChwsTemp', r.env?.chws ?? r.chwsTemp, 'temp');
  setIn('aUnitHeat', r.heat?.bgDensity ?? r.unitHeat);
  setIn('aFfuSpec', r.ffu?.size ?? r.ffuSize ?? '1.44');
  setIn('aFfuPower', r.ffu?.power_W ?? r.ffuPower);
  setIn('aFfuQty', r.ffu?.qty ?? r.ffuQty);
  setIn('aFfuV', r.ffu?.v ?? r.ffuV, 'vel');
  setIn('aRetType', r.ret?.type ?? r.returnType ?? 'floor');
  setIn('aRetArea', r.ret?.area ?? r.returnArea, 'area');
  setIn('aMauTarget', r.leak?.ach ?? r.mauTarget);
  setIn('aPeopleCount', r.people?.count ?? 0);

  // KPI 1: MAU
  const factor = parseFloat($('globalMauFactor')?.value) || 1.20;
  if ($('res_mau')) $('res_mau').innerText = Math.round(c.mau * factor).toLocaleString();
  if ($('res_exhaust')) $('res_exhaust').innerText = Math.round(c.totalExhaust).toLocaleString();
  if ($('mau_status')) {
    $('mau_status').innerText = c.mau >= 1 ? ' 正壓補氣' : '無補氣需求';
    $('mau_status').className = c.mau >= 1 ? 'badge-pass' : 'badge-info';
  }
  if ($('mau_range')) $('mau_range').innerText = `洩漏: ${Math.round(c.baseExhaust)} / 機台: ${Math.round(c.toolExhaust)}`;

  // KPI 2: ACH
  if ($('res_ach')) $('res_ach').innerText = c.ach.toFixed(1);
  if ($('disp_circ_flow')) $('disp_circ_flow').innerText = Math.round(c.totalFlow).toLocaleString();
  const isoG = CRITERIA.isoGuideline[r.isoGrade];
  if (isoG && $('ach_range')) {
    if (r.flowRegime === 'UDF') {
      $('ach_range').innerText = `UDF 風速: ${CRITERIA.udfV[0]}–${CRITERIA.udfV[1]} m/s`;
    } else {
      $('ach_range').innerText = `指引基準: ${isoG.achMin}–${isoG.achMax} ACH`;
    }
  }
  if ($('ach_status')) {
    if (r.flowRegime === 'UDF') {
      const v = num(r.ffu?.v ?? r.ffuV, 0.40);
      if (v >= CRITERIA.udfV[0] && v <= CRITERIA.udfV[1]) {
        $('ach_status').innerText = '符合指引';
        $('ach_status').className = 'badge-pass';
      } else if (v < CRITERIA.udfV[0]) {
        $('ach_status').innerText = '低於指引 (風速偏低)';
        $('ach_status').className = 'badge-warn';
      } else {
        $('ach_status').innerText = '高於指引 (能耗提示)';
        $('ach_status').className = 'badge-info';
      }
    } else if (isoG) {
      if (c.ach >= isoG.achMin && c.ach <= isoG.achMax) {
        $('ach_status').innerText = '符合指引';
        $('ach_status').className = 'badge-pass';
      } else if (c.ach < isoG.achMin) {
        $('ach_status').innerText = '低於指引';
        $('ach_status').className = 'badge-warn';
      } else {
        $('ach_status').innerText = '高於指引 (能耗提示)';
        $('ach_status').className = 'badge-info';
      }
    }
  }

  // KPI 3: Coil Temperature Drop & Approach Check
  if ($('res_dt_coil')) $('res_dt_coil').innerText = fmt(c.dtCoil, 2);
  if ($('disp_room_rt')) $('disp_room_rt').innerText = fmt(c.dccTotal / 3.51685, 1);
  if ($('balance_req')) $('balance_req').innerText = fmt(c.totalHeat, 1);
  if ($('balance_sup')) $('balance_sup').innerText = fmt(c.approach, 1);
  if ($('balance_bar')) {
    const pct = Math.min(100, Math.max(0, (c.dtCoil / 4.0) * 100));
    $('balance_bar').style.width = pct + '%';
    $('balance_bar').className = 'progress-fill ' + (c.dtCoilOk && c.approachOk ? 'bg-sky-500' : 'bg-amber-500');
  }
  if ($('balance_status')) {
    if (c.isTempInvalid) {
      $('balance_status').innerText = '輸入錯誤';
      $('balance_status').className = 'badge-crit';
    } else if (c.dtCoilOk && c.approachOk) {
      $('balance_status').innerText = '符合準則';
      $('balance_status').className = 'badge-pass';
    } else {
      $('balance_status').innerText = !c.dtCoilOk ? '盤管溫降過大' : 'Approach 過低';
      $('balance_status').className = 'badge-warn';
    }
  }

  // Temperature validation hint
  if ($('supply_temp_hint')) {
    if (c.isTempInvalid) {
      $('supply_temp_hint').innerHTML = '<span class="text-red-600 font-semibold"> 送風設定需低於回風溫度</span>';
      if ($('aTempOut')) $('aTempOut').classList.add('border-red-500', 'bg-red-50');
    } else if (c.hasSupplyDiffNote) {
      $('supply_temp_hint').innerHTML = `<span class="text-amber-700 font-bold">實際送風 ${c.t_supply_calc.toFixed(2)} °C (與設定偏差 ${c.supplyDiff.toFixed(2)} °C)</span>`;
      if ($('aTempOut')) $('aTempOut').classList.remove('border-red-500', 'bg-red-50');
    } else {
      $('supply_temp_hint').innerHTML = `<span class="text-slate-400">實際送風 ${c.t_supply_calc.toFixed(2)} °C</span>`;
      if ($('aTempOut')) $('aTempOut').classList.remove('border-red-500', 'bg-red-50');
    }
  }

  // FFU recommendations & outputs
  if ($('rec_ffu')) $('rec_ffu').innerText = c.recFfu;
  if ($('res_coverage')) $('res_coverage').innerText = c.coverage.toFixed(1);
  if ($('res_totalFlow')) $('res_totalFlow').innerText = Math.round(c.totalFlow).toLocaleString() + ' CMH';
  if ($('res_singleFlow')) $('res_singleFlow').innerText = Math.round(c.singleFlow).toLocaleString() + ' CMH';

  // Return air outputs
  if ($('res_retFaceV')) $('res_retFaceV').innerText = toDisp(c.retFaceV, 'vel', 2);
  if ($('res_retPerfV')) $('res_retPerfV').innerText = c.retPerfV.toFixed(2) + ' m/s';
  if ($('retFaceStatus')) {
    $('retFaceStatus').innerText = c.retOk ? `符合 (≤ ${c.retVlim.toFixed(1)} m/s)` : `超標 (建議開口 ≥ ${c.recReturnArea.toFixed(1)} m²)`;
    $('retFaceStatus').className = c.retOk ? 'badge-pass text-[9px]' : 'badge-crit text-[9px]';
  }

  // Dew point box
  if ($('res_dp')) $('res_dp').innerText = c.dp.toFixed(1);
  if ($('res_dp_margin')) $('res_dp_margin').innerText = c.dpMargin.toFixed(1);
  if ($('dpStatusMsg') && $('dpWarningBox')) {
    if (c.chwsCondense) {
      $('dpWarningBox').className = 'mb-3 p-2.5 rounded-sm border text-xs font-semibold flex items-center justify-between bg-red-50 border-red-300 text-red-800';
      $('dpStatusMsg').innerHTML = ` 嚴重結露！CHWS (${c.chws.toFixed(1)}°C) 低於露點 (${c.dp.toFixed(1)}°C)`;
    } else if (c.chwsTight) {
      $('dpWarningBox').className = 'mb-3 p-2.5 rounded-sm border text-xs font-semibold flex items-center justify-between bg-amber-50 border-amber-300 text-amber-800';
      $('dpStatusMsg').innerHTML = ` 裕度緊繃！露點裕度僅 ${c.dpMargin.toFixed(1)}°C (&lt; 1.5°C 建議值)`;
    } else {
      $('dpWarningBox').className = 'mb-3 p-2.5 rounded-sm border text-xs font-semibold flex items-center justify-between bg-emerald-50 border-emerald-300 text-emerald-800';
      $('dpStatusMsg').innerHTML = ' 乾盤管安全：CHWS 高於露點具備充裕安全裕度';
    }
  }

  // DCC outputs
  if ($('req_cooling')) $('req_cooling').innerText = c.dccTotal.toFixed(1);
  if ($('disp_dt2')) $('disp_dt2').innerText = c.dtCoil.toFixed(2);
  if ($('act_cooling')) $('act_cooling').innerText = c.dccTotal.toFixed(1);
  if ($('disp_chw_flow')) $('disp_chw_flow').innerText = Math.round(c.chw_LPM);
  if ($('disp_chw_m3h')) $('disp_chw_m3h').innerText = c.chw_m3h.toFixed(2);
  if ($('disp_dcc_flow')) $('disp_dcc_flow').innerText = Math.round(c.dccTotalAirflow).toLocaleString();
  if ($('disp_dcc_ratio')) $('disp_dcc_ratio').innerText = c.dccAirflowRatio.toFixed(1) + '%';
  if ($('dcc_match')) {
    $('dcc_match').innerText = (c.dtCoilOk && c.approachOk) ? '符合 (ΔT ≤ 4.0, App ≥ 3.0)' : '不符準則';
    $('dcc_match').className = (c.dtCoilOk && c.approachOk) ? 'badge-pass text-[9px]' : 'badge-warn text-[9px]';
  }
  if ($('dcc_bar')) {
    const dccPct = Math.min(100, Math.max(0, (c.dtCoil / 4.0) * 100));
    $('dcc_bar').style.width = dccPct + '%';
    $('dcc_bar').className = 'progress-fill ' + (c.dtCoilOk && c.approachOk ? 'bg-sky-500' : 'bg-amber-500');
  }

  renderDccTable(r, c);
  // Update Right Rail Checks & Key Results dynamically
  if (typeof evaluateRoomChecks === 'function') {
    const rChecks = evaluateRoomChecks(r, project?.basis, c);
    rChecks.forEach(chk => {
      const el = $(chk.id);
      if (el) {
        el.innerText = chk.status;
        el.className = 'badge ' + (chk.status === 'OK' ? 'badge-ok' : (chk.status === 'WARN' ? 'badge-warn' : (chk.status === 'FAIL' ? 'badge-fail' : 'badge-info')));
      }
    });
  }
  if ($('chk_ret_face')) {
    const isRetOk = c.retOk ?? true;
    $('chk_ret_face').innerText = isRetOk ? 'OK' : 'WARN';
    $('chk_ret_face').className = 'badge ' + (isRetOk ? 'badge-ok' : 'badge-warn');
  }
  if ($('kpi_tot_flow')) $('kpi_tot_flow').innerText = typeof toDisp === 'function' ? toDisp(c.totalFlow, 'airflow') : Math.round(c.totalFlow).toLocaleString();
  if ($('kpi_dt_room')) $('kpi_dt_room').innerText = typeof toDisp === 'function' ? toDisp(c.dtRoom, 'dt', 2) : c.dtRoom.toFixed(2);
  if ($('kpi_coil_load')) $('kpi_coil_load').innerText = typeof toDisp === 'function' ? toDisp(c.totalHeat, 'heat', 1) : c.totalHeat.toFixed(1);
  if ($('kpi_dcc_rt')) $('kpi_dcc_rt').innerText = (c.dccTotal / 3.51685).toFixed(1);
  if ($('kpi_mau_flow')) $('kpi_mau_flow').innerText = typeof toDisp === 'function' ? toDisp(c.mau, 'airflow') : Math.round(c.mau).toLocaleString();
  if ($('kpi_mau_rt')) {
    const mauCoil = typeof calcMAUCoilLoad === 'function' ? calcMAUCoilLoad(c.mau, project.basis, r) : null;
    $('kpi_mau_rt').innerText = mauCoil && mauCoil.hasOA ? mauCoil.q_mau_coil_rt.toFixed(1) : '—';
  }

  // Property-grid results that previously had no binding
  const dispFmt = (v, dim, d) => {
    const n = Number(toDisp(v, dim, d));
    return isNaN(n) ? '—' : n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
  };
  if ($('res_vol')) $('res_vol').innerText = dispFmt(c.vol, 'vol', 1);
  if ($('disp_dp')) $('disp_dp').innerText = dispFmt(c.dp, 'temp', 1);
  if ($('res_ffuHeat')) $('res_ffuHeat').innerText = dispFmt(c.ffuHeat, 'heat', 1);
  if ($('res_toolHeat')) $('res_toolHeat').innerText = dispFmt(c.toolHeatAir, 'heat', 1);
  if ($('res_totalHeat')) $('res_totalHeat').innerText = dispFmt(c.totalHeat, 'heat', 1);
  if ($('rec_return_area')) $('rec_return_area').innerText = dispFmt(c.recReturnArea, 'area', 1);
  if ($('res_mau_net')) $('res_mau_net').innerText = dispFmt(c.mau, 'airflow', 0);
  if ($('res_dp_margin')) $('res_dp_margin').innerText = dispFmt(c.dpMargin, 'dt', 1);
  if ($('kpi_tot_flow')) $('kpi_tot_flow').innerText = dispFmt(c.totalFlow, 'airflow', 0);
  if ($('kpi_mau_flow')) $('kpi_mau_flow').innerText = dispFmt(c.mau, 'airflow', 0);
  if (!$('toolTbody')?.contains(document.activeElement)) renderToolList();
  renderRoomSchematic(r, c);
  renderRoom3D(r, c);
  renderRoomGauges(r, c);
  renderRoomRecs(r, c);
  renderRoomExtras(r, c);
  if ($('res_dp_margin')) $('res_dp_margin').style.color = c.chwsCondense ? 'var(--fail)' : (c.chwsTight ? 'var(--warn)' : 'var(--ok)');
}

function renderDccTable(r, c) {
  const tbody = $('dccBody');
  if (!tbody) return;
  const dccs = r.dcc || r.dccList || [];
  tbody.innerHTML = dccs.map(d => {
    const L = num(d.L ?? d.length, 1.2);
    const W = num(d.W ?? d.width, 1.2);
    const v = num(d.v, 2.5);
    const qty = num(d.qty ?? d.count, 1);
    const flow_m3s = v * L * W * qty;
    const kw = flow_m3s * 1.20 * 1.005 * c.dtCoil;
    return `
      <tr class="hover:bg-sky-50/50 transition-colors">
        <td class="p-2">
          <div class="flex items-center gap-1">
            <input type="number" step="0.1" value="${L}" onchange="updDCC('${d.id}','length',this.value)" class="ei w-14 text-center p-0.5">
            <span class="text-slate-400">×</span>
            <input type="number" step="0.1" value="${W}" onchange="updDCC('${d.id}','width',this.value)" class="ei w-14 text-center p-0.5">
          </div>
        </td>
        <td class="p-2 text-center">
          <input type="number" step="0.1" value="${v}" onchange="updDCC('${d.id}','v',this.value)" class="ei w-14 text-center p-0.5 text-sky-700">
        </td>
        <td class="p-2 text-center">
          <input type="number" value="${qty}" onchange="updDCC('${d.id}','count',this.value)" class="ei w-12 text-center p-0.5">
        </td>
        <td class="p-2 text-right mono text-slate-500">
          ${qty > 0 ? (kw / qty).toFixed(1) : '—'}
        </td>
        <td class="p-2 text-right mono font-semibold text-sky-800">
          ${kw.toFixed(1)}
        </td>
        <td class="p-2 text-center">
          <button onclick="delDCC('${d.id}')" class="text-slate-300 hover:text-red-500 font-bold transition-colors">×</button>
        </td>
      </tr>
    `;
  }).join('') || '<tr><td colspan="6" class="tool-empty">尚無盤管模組，點「新增模組」加入</td></tr>';
}

// True when any quantity in the room exceeds its requirement by more than the over-design threshold
function roomHasOverDesign(r, c) {
  try { return typeof buildRoomRecs === 'function' && buildRoomRecs(r, c).some(x => x.status === 'over'); } catch (e) { return false; }
}

function renderRoomList() {
  const container = $('roomList');
  if (!container) return;

  const q = ($('roomSearchInput')?.value || '').toLowerCase().trim();
  const filtered = project.rooms.filter(r => !q || r.name.toLowerCase().includes(q) || (r.group && r.group.toLowerCase().includes(q)));

  // Group by group
  const groups = {};
  filtered.forEach(r => {
    const g = r.group || 'Default';
    if (!groups[g]) groups[g] = [];
    groups[g].push(r);
  });

  let html = '';
  Object.keys(groups).forEach(g => {
    html += `<div class="tree-group-header">${esc(g)}</div>`;
    groups[g].forEach(r => {
      const c = calcRoom(r);
      const isAct = r.id === project.activeId;
      const allOk = c.dtCoilOk && c.approachOk && c.chwsSafe && c.retOk;
      const dotClass = allOk ? 'dot-ok' : (c.dtCoilOk && c.approachOk ? 'dot-warn' : 'dot-fail');
      const isUdf = r.flowRegime === 'UDF';
      const regimeLabel = isUdf ? 'UDF' : (r.isoGrade ? 'ISO ' + r.isoGrade : 'Custom');
      const achDisp = isUdf ? ((r.ffu?.v ?? r.ffuV ?? 0.40).toFixed(2) + ' m/s') : (c.ach.toFixed(0) + ' ACH');
      const areaDisp = typeof toDisp === 'function' ? toDisp(r.area, 'area') : r.area;
      const areaUnit = typeof u === 'function' ? u('area') : 'm²';

      html += `
        <div onclick="selectRoom('${r.id}')" class="tree-item ${isAct ? 'active' : ''}">
          <div class="tree-item-body">
            <div class="tree-item-name-row">
              <span class="tree-item-name">${esc(r.name)}</span>
              <span class="status-dot ${dotClass}" title="${allOk ? 'OK' : 'WARN / FAIL'}"></span>
            </div>
            <div class="tree-item-meta">
              <span>${regimeLabel}</span>
              <span>${Number(areaDisp).toLocaleString(undefined, { maximumFractionDigits: 0 })} ${areaUnit}</span>
              <b>${achDisp}</b>${roomHasOverDesign(r, c) ? '<span class="tree-over" title="有超量設計項目">超量</span>' : ''}
            </div>
          </div>
        </div>
      `;
    });
  });
  container.innerHTML = html;
}

function renderToolList() {
  const r = getRoom();
  if (!r) return;
  const tbody = $('toolTbody');
  if (!tbody) return;
  r.tools = r.tools || [];

  tbody.innerHTML = r.tools.map(t => {
    const p = num(t.power_kW ?? t.heat, 0);
    const div = num(t.diversity, 1.0);
    const toAir = num(t.toAir, 0.3);
    const toPCW = num(t.toPCW, 0.6);
    const toExh = num(t.toExh, 0.1);
    const exh = num(t.exhaust_CMH ?? t.exhaust, 0);
    const q = num(t.qty, 1);

    const sumSplit = toAir + toPCW + toExh;
    const isSplitValid = Math.abs(sumSplit - 1.0) <= 0.01;

    const subAir = p * div * toAir * q;
    const subPCW = p * div * toPCW * q;
    const subExh = exh * div * q;

    return `
      <tr class="hover:bg-slate-50 transition-colors" data-tool-id="${t.id}">
        <td class="p-2">
          <input type="text" value="${esc(t.name)}" oninput="updTool('${t.id}', 'name', this.value)" class="ei w-full py-1 text-xs">
          ${t.isLegacyTool ? '<span class="text-[9px] bg-amber-100 text-amber-800 px-1 rounded block mt-0.5 font-bold">舊版資料: 機台熱全數計入空氣側</span>' : ''}
        </td>
        <td class="p-2">
          <input type="number" step="0.5" value="${p}" onchange="updTool('${t.id}', 'power_kW', this.value)" class="ei w-full text-center py-1 text-xs text-amber-700">
        </td>
        <td class="p-2">
          <input type="number" step="0.05" min="0" max="1" value="${div}" onchange="updTool('${t.id}', 'diversity', this.value)" class="ei w-full text-center py-1 text-xs">
        </td>
        <td class="p-2">
          <div class="flex items-center gap-1 text-[11px] ${!isSplitValid ? 'border border-red-500 rounded p-0.5 bg-red-50' : ''}">
            <input type="number" step="0.05" min="0" max="1" value="${toAir}" onchange="updTool('${t.id}', 'toAir', this.value)" class="ei w-12 text-center p-0.5 text-amber-700" title="散至室內空氣比">
            <span class="text-slate-400">/</span>
            <input type="number" step="0.05" min="0" max="1" value="${toPCW}" onchange="updTool('${t.id}', 'toPCW', this.value)" class="ei w-12 text-center p-0.5 text-blue-700" title="PCW 冰水冷卻比">
            <span class="text-slate-400">/</span>
            <input type="number" step="0.05" min="0" max="1" value="${toExh}" onchange="updTool('${t.id}', 'toExh', this.value)" class="ei w-12 text-center p-0.5 text-sky-700" title="排氣帶走熱量比">
          </div>
          ${!isSplitValid ? '<span class="text-[9px] text-red-600 block mt-0.5 font-bold">比例總和需為 1.0</span>' : ''}
        </td>
        <td class="p-2">
          <div class="flex items-center gap-1">
            <input type="number" value="${exh}" onchange="updTool('${t.id}', 'exhaust_CMH', this.value)" class="ei w-20 text-center py-1 text-xs text-sky-700">
            <select onchange="updTool('${t.id}', 'exhType', this.value)" class="ei text-[10px] p-1">
              <option value="GEX" ${t.exhType === 'GEX' ? 'selected' : ''}>GEX 一般排</option>
              <option value="SEX" ${t.exhType === 'SEX' ? 'selected' : ''}>SEX 酸性排</option>
              <option value="AEX" ${t.exhType === 'AEX' ? 'selected' : ''}>AEX 鹼性排</option>
              <option value="VEX" ${t.exhType === 'VEX' ? 'selected' : ''}>VEX 揮發排</option>
              <option value="熱排" ${t.exhType === '熱排' ? 'selected' : ''}>熱排氣</option>
            </select>
          </div>
        </td>
        <td class="p-2">
          <input type="number" value="${q}" onchange="updTool('${t.id}', 'qty', this.value)" class="ei w-full text-center py-1 text-xs">
        </td>
        <td class="p-2 text-right mono text-[10px] text-slate-700 tool-sub-total">
          <div class="text-amber-700 font-bold">${subAir.toFixed(1)} kW (空氣)</div>
          <div class="text-blue-700">${subPCW.toFixed(1)} kW (PCW)</div>
          <div class="text-sky-700">${Math.round(subExh).toLocaleString()} CMH</div>
        </td>
        <td class="p-2 text-center">
          <button onclick="delTool('${t.id}')" class="text-slate-300 hover:text-red-500 font-semibold text-base transition-colors" title="刪除此機台">×</button>
        </td>
      </tr>
    `;
  }).join('') || '<tr><td colspan="8" class="tool-empty">尚無機台，點「新增機台」加入製程設備</td></tr>';

  const c = calcRoom(r);
  if ($('toolTotalHeatAir')) $('toolTotalHeatAir').innerText = c.toolHeatAir.toFixed(1);
  if ($('toolTotalHeatPCW')) $('toolTotalHeatPCW').innerText = (c.toolHeatPCW || 0).toFixed(1);
  if ($('toolTotalExh')) $('toolTotalExh').innerText = Math.round(c.toolExhaust).toLocaleString();
}

function openToolModal() {
  if ($('toolModal')) $('toolModal').style.display = 'flex';
  renderToolList();
}

function closeToolModal() {
  if ($('toolModal')) $('toolModal').style.display = 'none';
}

function addTool() {
  pushHistory();
  const r = getRoom();
  if (!r) return;
  r.tools = r.tools || [];
  r.tools.push({
    id: 't' + Date.now(),
    name: '新製程設備',
    power_kW: 10.0,
    diversity: 1.0,
    toAir: 0.3,
    toPCW: 0.6,
    toExh: 0.1,
    exhaust_CMH: 1500,
    exhType: 'GEX',
    qty: 1,
    heat: 10.0,
    exhaust: 1500
  });
  calcAll();
  renderToolList();
}

function addPresetTool(name, exhaust, heat) {
  const r = getRoom();
  if (!r) return;
  r.tools = r.tools || [];
  let toAir = 0.3, toPCW = 0.6, toExh = 0.1, exhType = 'GEX';
  if (name.includes('微影') || name.includes('Stepper')) {
    toAir = 0.2; toPCW = 0.7; toExh = 0.1; exhType = 'GEX';
  } else if (name.includes('塗膠') || name.includes('Developer')) {
    toAir = 0.3; toPCW = 0.5; toExh = 0.2; exhType = 'SEX';
  } else if (name.includes('蝕刻') || name.includes('Etch')) {
    toAir = 0.2; toPCW = 0.7; toExh = 0.1; exhType = 'AEX';
  } else if (name.includes('酸鹼') || name.includes('Wet')) {
    toAir = 0.1; toPCW = 0.7; toExh = 0.2; exhType = 'SEX';
  } else if (name.includes('薄膜') || name.includes('CVD')) {
    toAir = 0.15; toPCW = 0.75; toExh = 0.1; exhType = 'SEX';
  } else if (name.includes('CMP')) {
    toAir = 0.1; toPCW = 0.8; toExh = 0.1; exhType = 'GEX';
  }

  r.tools.push({
    id: 't' + Date.now(),
    name,
    power_kW: heat,
    diversity: 1.0,
    toAir,
    toPCW,
    toExh,
    exhaust_CMH: exhaust,
    exhType,
    qty: 1,
    heat,
    exhaust
  });
  calcAll();
  renderToolList();
  showToast(`已新增機台：${name}`);
}

function updTool(id, field, val) {
  const r = getRoom();
  if (!r) return;
  const t = r.tools.find(x => x.id === id);
  if (t) {
    if (field === 'name' || field === 'exhType') {
      t[field] = val;
    } else {
      t[field] = parseFloat(val) || 0;
      if (field === 'power_kW') t.heat = t[field];
      if (field === 'exhaust_CMH') t.exhaust = t[field];
    }
  }
  calcAll();
  if (field !== 'name') renderToolList();
}

function delTool(id) {
  pushHistory();
  const r = getRoom();
  if (!r) return;
  r.tools = r.tools.filter(x => x.id !== id);
  calcAll();
  renderToolList();
}

const ROOM_STRING_FIELDS = new Set(['name', 'isoGrade', 'flowRegime', 'heatMode', 'ffuSize', 'returnType', 'note', 'ffu.size', 'ret.type', 'layout.dcc', 'layout.sides', 'leak.method', 'group', 'heat.mode']);

const ROOM_NULLABLE_FIELDS = new Set(['env.tTol', 'env.rhTol', 'env.mauSupplyT']);

function setRoomPath(r, path, val) {
  const keys = path.split('.');
  let o = r;
  keys.slice(0, -1).forEach(k => {
    if (!o[k] || typeof o[k] !== 'object') o[k] = {};
    o = o[k];
  });
  o[keys[keys.length - 1]] = val;
}

function upd(field, val) {
  pushHistory();
  const r = getRoom();
  if (!r) return;
  if (field.includes('.')) {
    // Nested schema path, e.g. 'env.tReturn', 'ffu.qty', 'ret.type'
    const blank = (val === '' || val == null) && ROOM_NULLABLE_FIELDS.has(field);   // blank = inherit design basis
    setRoomPath(r, field, blank ? null : (ROOM_STRING_FIELDS.has(field) ? val : (parseFloat(val) || 0)));
  } else if (ROOM_STRING_FIELDS.has(field)) {
    r[field] = val;
    if (field === 'returnType') {
      r.ret = r.ret || {};
      r.ret.type = val;
    }
  } else {
    const numVal = parseFloat(val) || 0;
    r[field] = numVal;
    if (field === 'tempIn') { r.env = r.env || {}; r.env.tReturn = numVal; }
    if (field === 'tempOut') { r.env = r.env || {}; r.env.tSupplySet = numVal; }
    if (field === 'rh') { r.env = r.env || {}; r.env.rh = numVal; }
    if (field === 'chwsTemp') { r.env = r.env || {}; r.env.chws = numVal; }
    if (field === 'mauTarget') { r.leak = r.leak || {}; r.leak.ach = numVal; }
    if (field === 'returnArea') { r.ret = r.ret || {}; r.ret.area = numVal; }
    if (field === 'returnPerf') { r.ret = r.ret || {}; r.ret.perf = numVal; }
  }
  calcAll();
}

function addDCC() {
  pushHistory();
  const r = getRoom();
  if (!r) return;
  r.dccList = r.dccList || r.dcc || [];
  r.dccList.push({
    id: 'd' + Date.now(),
    length: 1.2,
    width: 1.2,
    v: 2.5,
    count: 2,
    L: 1.2,
    W: 1.2,
    qty: 2,
    vendorCapacity_kW: 0
  });
  r.dcc = r.dccList;
  calcAll();
}

function delDCC(id) {
  pushHistory();
  const r = getRoom();
  if (!r) return;
  r.dccList = (r.dccList || r.dcc || []).filter(x => x.id !== id);
  r.dcc = r.dccList;
  calcAll();
}

function updDCC(id, field, val) {
  const r = getRoom();
  if (!r) return;
  const d = (r.dccList || r.dcc || []).find(x => x.id === id);
  if (d) {
    const v = parseFloat(val) || 0;
    d[field] = v;
    if (field === 'length') d.L = v;
    if (field === 'width') d.W = v;
    if (field === 'count') d.qty = v;
  }
  calcAll();
}

function addRoom() {
  pushHistory();
  const id = 'r' + Date.now();
  project.rooms.push({
    id,
    name: t('msg.newRoom') + (project.rooms.length + 1),
    group: 'L1 Fab',
    isoGrade: '7',
    flowRegime: 'NUDF',
    area: 120,
    height: 3.2,
    mauTarget: 1.2,
    ffuQty: 15,
    ffuV: 0.40,
    ffuSize: '1.44',
    ffuCustomArea: 1.44,
    ffuPower: 350,
    heatMode: 'detail',
    quickHeatDensity: 0.3,
    unitHeat: 0.12,
    tempIn: 24.0,
    tempOut: 22.0,
    rh: 45,
    chwsTemp: 13.0,
    env: { tReturn: 24.0, tSupplySet: 22.0, rh: 45, chws: 13.0 },
    returnArea: 6.0,
    returnType: 'floor',
    returnPerf: 25,
    dccList: [],
    dcc: [],
    tools: [],
    note: ''
  });
  project.activeId = id;
  calcAll();
  showToast(t('msg.toastCreate'));
}

function copyRoom() {
  pushHistory();
  const r = getRoom();
  if (!r) return;
  const newId = 'r' + Date.now();
  const copy = JSON.parse(JSON.stringify(r));
  copy.id = newId;
  copy.name = r.name + t('msg.copySuffix');
  copy.dccList = (copy.dccList || []).map(d => ({ ...d, id: 'd' + Date.now() + Math.random().toString(36).slice(2, 5) }));
  copy.tools = (copy.tools || []).map(t => ({ ...t, id: 't' + Date.now() + Math.random().toString(36).slice(2, 5) }));
  project.rooms.push(copy);
  project.activeId = newId;
  calcAll();
  showToast(t('msg.toastCopy'));
}

function deleteRoom() {
  pushHistory();
  if (project.rooms.length <= 1) return showToast(t('msg.toastMin'));
  project.rooms = project.rooms.filter(r => r.id !== project.activeId);
  project.activeId = project.rooms[0].id;
  calcAll();
  showToast(t('msg.toastDelete'));
}

function selectRoom(id) {
  project.activeId = id;
  calcAll();
}

function filterRooms(val) {
  renderRoomList();
}

// ── Title Block Actions ──
function openMetaModal() {
  const m = project.meta || {};
  if ($('metaProjectName')) $('metaProjectName').value = m.projectName || '';
  if ($('metaProjectNo')) $('metaProjectNo').value = m.projectNo || '';
  if ($('metaDocNo')) $('metaDocNo').value = m.docNo || '';
  if ($('metaRev')) $('metaRev').value = m.rev || 'A';
  if ($('metaClient')) $('metaClient').value = m.client || '';
  if ($('metaEngineer')) $('metaEngineer').value = m.engineer || '';
  if ($('metaChecker')) $('metaChecker').value = m.checker || '';
  if ($('metaDate')) $('metaDate').value = m.date || new Date().toISOString().slice(0, 10);
  if ($('metaNotes')) $('metaNotes').value = m.notes || '';
  if ($('metaModal')) $('metaModal').style.display = 'flex';
}

function closeMetaModal() {
  if ($('metaModal')) $('metaModal').style.display = 'none';
}

function updMeta(field, val) {
  pushHistory();
  project.meta = project.meta || {};
  project.meta[field] = val;
  updateMetaDisplay();
  triggerAutoSave();
}

function updateMetaDisplay() {
  const m = project.meta || {};
  if ($('disp_meta_name')) $('disp_meta_name').innerText = m.projectName || '未命名專案';
  if ($('disp_meta_docno')) $('disp_meta_docno').innerText = m.docNo || 'CR-CALC-001';
  if ($('disp_meta_rev')) $('disp_meta_rev').innerText = 'Rev ' + (m.rev || 'A');
}

// Global Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    if (e.shiftKey) {
      e.preventDefault();
      redo();
    } else {
      e.preventDefault();
      undo();
    }
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redo();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    exportProjectJSON();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
    // Only copy room if not currently inside a text input
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    e.preventDefault();
    copyRoom();
  }
});

// Attach math evaluation on Enter / change for all number inputs
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el && el.tagName === 'INPUT' && (el.type === 'number' || el.type === 'text') && el.classList.contains('ei')) {
    const val = el.value;
    const evaluated = evaluateSimpleMath(val);
    if (evaluated !== null) {
      el.value = evaluated;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
});

window.onload = () => {
  // Cache initial pristine template for HTML export (Bug B7)
  window._initialHTMLTemplate = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;

  applyTranslations();
  calcAll();
  checkAutoSave();

  if (window.location.search.includes('test=1')) {
    const testRes = runSelfTest();
    const testBanner = document.createElement('div');
    testBanner.id = 'selfTestBanner';
    testBanner.className = 'bg-slate-900 text-white px-4 py-2 text-xs font-bold flex justify-between items-center border-b-2 border-emerald-500 z-50 sticky top-0';
    testBanner.innerHTML = `
      <div class="flex items-center gap-2">
        <span class="px-2 py-0.5 rounded text-[10px] font-semibold ${testRes.allPass ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'}">
          ${testRes.allPass ? 'PASS' : 'FAIL'}
        </span>
        <span>v10 Section 7 Self-Test: 18/18 checks executed. (Details in Console)</span>
      </div>
      <button onclick="this.parentElement.remove()" class="text-slate-400 hover:text-white"></button>
    `;
    document.body.prepend(testBanner);
  }
};

// Press Esc to close modal/drawer
document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') {
    closeTrace();
    closeMetaModal();
    if (typeof closeSaveHtmlModal === 'function') closeSaveHtmlModal();
    closeDelModal();
  }
});

// Override switchTab to handle new Phase 5 panels
function switchTab(name) {
  ['room', 'summary', 'basis', 'checks', 'psychro', 'report'].forEach(tname => {
    const p = $('panel_' + tname);
    const b = $('tab_' + tname);
    if (p) p.classList.add('hidden');
    if (b) b.classList.remove('active');
  });
  const actPanel = $('panel_' + name);
  const actBtn = $('tab_' + name);
  if (actPanel) actPanel.classList.remove('hidden');
  if (actBtn) actBtn.classList.add('active');

  if (name === 'basis') renderBasisTab();
  if (name === 'checks') renderChecksTab();
  if (name === 'summary') renderSummary();
  if (name === 'psychro') renderPsychroTab();
  if (name === 'room') refreshRoomUI();
  if (name === 'report') renderReportTab();
  document.body.classList.toggle('on-room', name === 'room');
  const col = document.querySelector('.app-center-col');
  if (col) col.scrollTop = 0;
}

// Status bar: live FAIL / WARN totals across all rooms
function updateStatusBar() {
  let fail = 0, warn = 0;
  project.rooms.forEach(r => {
    evaluateRoomChecks(r, project.basis, calcRoom(r)).forEach(chk => {
      if (chk.status === 'FAIL') fail++;
      else if (chk.status === 'WARN') warn++;
    });
  });
  if ($('sb_fail')) $('sb_fail').innerText = fail;
  if ($('sb_warn')) $('sb_warn').innerText = warn;
  if ($('sb_fail_dot')) $('sb_fail_dot').className = 'sb-dot' + (fail ? ' fail' : ' ok');
  if ($('sb_warn_dot')) $('sb_warn_dot').className = 'sb-dot' + (warn ? ' warn' : ' ok');
}

function saveMetaModal() {
  pushHistory();
  project.meta = project.meta || {};
  const map = { metaProjectName: 'projectName', metaProjectNo: 'projectNo', metaDocNo: 'docNo', metaRev: 'rev', metaClient: 'client', metaEngineer: 'engineer', metaChecker: 'checker', metaDate: 'date', metaNotes: 'notes' };
  Object.keys(map).forEach(id => { if ($(id)) project.meta[map[id]] = $(id).value; });
  updateMetaDisplay();
  triggerAutoSave();
  closeMetaModal();
}

function openDelModal() {
  const r = getRoom();
  if (!r) return;
  if (project.rooms.length <= 1) return showToast(t('msg.toastMin'));
  if ($('delRoomName')) $('delRoomName').innerText = r.name;
  if ($('delModal')) $('delModal').style.display = 'flex';
}

function closeDelModal() {
  if ($('delModal')) $('delModal').style.display = 'none';
}

function confirmDeleteRoom() {
  closeDelModal();
  deleteRoom();
}
